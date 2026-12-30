import { createSignal, For, Show, onCleanup } from "solid-js";
import {
  AppRoot,
  SafeArea,
  ScrollView,
  Button,
  Heading,
  HStack,
  Stack,
  Text,
  TextInput
} from "@stingjs/native";
import { Clipboard } from "@stingjs/clipboard";
import { createNativeModule } from "@stingjs/modules-core";
import { arcadeClient, type ArcadeTransport } from "./shared/client";
import type { RoomView } from "./shared/arcade";
const bridge = createNativeModule("Arcade");
const api: ArcadeTransport = {
  async request<T>(path: string, payload?: object) {
    const raw = await bridge.callAsync<string>("request", [path, payload ? JSON.stringify(payload) : ""]);
    if (!raw) throw new Error("Connection interrupted.");
    const data = JSON.parse(raw);
    if (data?.error) throw new Error(data.error);
    return data as T;
  },
  subscribe(path, receive, lost) {
    const stream = bridge.addListener("frame", (frame) => {
      if (typeof frame !== "string") return;
      try {
        const data = JSON.parse(frame);
        if (data.path !== path) return;
        if (!data.body) lost();
        else receive(JSON.parse(data.body));
      } catch {
        lost();
      }
    });
    void bridge.callAsync("watch", [path]).catch(lost);
    return () => {
      stream.remove();
      void bridge.callAsync("close", []).catch(() => {});
    };
  }
};
export default function App() {
  const client = arcadeClient(api);
  const [room, setRoom] = createSignal<RoomView>(),
    [busy, lock] = createSignal(false);
  const [message, say] = createSignal("Choose a game or paste an invitation.");
  const [code, input] = createSignal("");
  type Member = { name: string; email?: string; rooms?: { id: string; mode: string }[] };
  const [member, setMember] = createSignal<Member>();
  const [address, setAddress] = createSignal(""),
    [link, setLink] = createSignal(""),
    [sent, setSent] = createSignal(false);
  const [recent, setRecent] = createSignal<Member["rooms"]>([]);
  const remember = (m: Member) => {
    setMember(m);
    setRecent(m.rooms || []);
    started = true;
  };
  async function account(action: "request" | "verify" | "logout") {
    if (busy()) return;
    lock(true);
    say("");
    try {
      if (action === "logout") {
        await api.request("/api/arcade/auth/logout", {});
        started = false;
        setMember(undefined);
        setRecent([]);
        input("");
        say("Signed out.");
      } else if (action === "request") {
        if (!started) remember(await api.request<Member>("/api/arcade/guest", {}));
        await api.request("/api/arcade/auth/request", { email: address().trim() });
        setSent(true);
        setAddress("");
        say("Copy your email link and paste it here within 10 minutes.");
      } else {
        const prefix = "__NGG_ORIGIN__/#login=",
          href = link().trim();
        const token = href.startsWith(prefix) ? href.slice(prefix.length) : "";
        if (!/^[a-f0-9]{64}$/.test(token)) {
          say("Paste the complete link for this NGG site.");
          return;
        }
        setLink("");
        remember(await api.request<Member>("/api/arcade/auth/verify", { token }));
        setSent(false);
        input("");
        say("Signed in. Choose a saved game or start a new one.");
      }
    } catch (e) {
      say(e instanceof Error ? e.message : "Unable to reach your account.");
    } finally {
      lock(false);
    }
  }
  let close: (() => void) | undefined,
    started = false;
  const watch = (r: RoomView) => {
    close?.();
    setRoom(r);
    close = client.watch(
      r.id,
      (next) => {
        const old = room();
        if (next.id === r.id && (!old || next.version >= old.version)) {
          setRoom(next);
          say("");
        }
      },
      () => say("Connection lost. Refresh to reconnect.")
    );
  };
  const open = async (job: () => Promise<RoomView>, reconnect = true) => {
    if (busy()) return;
    lock(true);
    say("");
    try {
      if (!started) {
        remember(await client.guest());
      }
      const next = await job();
      if (reconnect) {
        setRecent((old) =>
          [{ id: next.id, mode: next.mode }, ...(old ?? []).filter((r) => r.id !== next.id)].slice(0, 12)
        );
        watch(next);
      } else if (next.version >= (room()?.version ?? 0)) setRoom(next);
    } catch (e) {
      say(e instanceof Error ? e.message : "Refresh to reconnect.");
    } finally {
      lock(false);
    }
  };
  function join() {
    const id = code()
      .trim()
      .match(/(?:^|#)([0-9a-f]{32})$/)?.[1];
    if (!id) {
      say("Paste the NGG Tic-Tac-Toe invite or room code.");
      return;
    }
    void open(async () => (await client.entry(id)) ?? (await client.join(id)));
  }
  function refresh() {
    const r = room();
    if (r) void open(() => client.state(r.id));
  }
  function leave() {
    close?.();
    close = undefined;
    setRoom(undefined);
    say("Choose your next game.");
  }
  onCleanup(() => close?.());
  return (
    <AppRoot
      onAppStateChange={(e) => {
        if (e.state === "active") refresh();
        if (e.state === "background") {
          close?.();
          close = undefined;
        }
      }}
    >
      <SafeArea>
        <ScrollView>
          <Stack p="4" gap="3" bg="#150d2a">
            <Heading level={1} sx={{ color: "#ffdb44" }}>
              NGG.GG
            </Heading>
            <Text sx={{ color: "#66fbfc" }}>TIC-TAC-TOE • NATIVE ARCADE</Text>
            <Show
              when={room()}
              fallback={
                <Stack gap="3">
                  <Button
                    variant="primary"
                    disabled={busy()}
                    onPress={() => void open(() => client.create("solo"))}
                  >
                    Play Nova
                  </Button>
                  <Button disabled={busy()} onPress={() => void open(() => client.create("duel"))}>
                    Invite a friend
                  </Button>
                  <TextInput
                    value={code()}
                    onChangeText={input}
                    placeholder="Room code or link"
                    accessibilityLabel="Invite link"
                    bg="#f5f1ff"
                  />
                  <Button disabled={busy()} onPress={join}>
                    Join a game
                  </Button>
                  <For each={recent()?.slice(0, 4)}>
                    {(r) => (
                      <Button disabled={busy()} onPress={() => void open(() => client.state(r.id))}>
                        Resume {r.mode === "solo" ? "Nova" : "duel"} · {r.id.slice(-5)}
                      </Button>
                    )}
                  </For>
                  <Show
                    when={member()?.email}
                    fallback={
                      <>
                        <Text sx={{ color: "#efe0ff" }}>
                          Keep your games across devices. Returning players load their existing account and
                          leave guest games behind.
                        </Text>
                        <Show
                          when={sent()}
                          fallback={
                            <>
                              <TextInput
                                value={address()}
                                onChangeText={setAddress}
                                placeholder="Email address"
                                accessibilityLabel="Email address"
                                bg="#f5f1ff"
                              />
                              <Button
                                disabled={busy() || !address().trim()}
                                onPress={() => void account("request")}
                                accessibilityLabel="Request link"
                              >
                                Email a sign-in link
                              </Button>
                            </>
                          }
                        >
                          <TextInput
                            value={link()}
                            onChangeText={setLink}
                            placeholder="Paste the link from your email"
                            accessibilityLabel="Sign-in link"
                            bg="#f5f1ff"
                          />
                          <Button
                            disabled={busy() || !link()}
                            onPress={() => void account("verify")}
                            accessibilityLabel="Confirm link"
                          >
                            Confirm sign-in
                          </Button>
                          <Button
                            disabled={busy()}
                            onPress={() => {
                              setSent(false);
                              setLink("");
                              say("");
                            }}
                          >
                            Use a different email
                          </Button>
                        </Show>
                      </>
                    }
                  >
                    <Button
                      disabled={busy()}
                      onPress={() => void account("logout")}
                      accessibilityLabel="Sign out"
                    >
                      Sign out · {member()?.name}
                    </Button>
                  </Show>
                </Stack>
              }
            >
              {(r) => (
                <Stack gap="2">
                  <Text sx={{ color: "#fff" }}>
                    Round {r().round} • You are {r().you} • X {r().score.X} – O {r().score.O}
                  </Text>
                  <Text sx={{ color: "#ffdd75" }}>
                    {r().status === "waiting"
                      ? "Waiting for your friend"
                      : r().result === "draw"
                        ? "Draw"
                        : r().result
                          ? r().result === r().you
                            ? "You won!"
                            : "You lost"
                          : r().turn === r().you
                            ? "Your turn"
                            : "Their turn"}
                  </Text>
                  <Show when={r().status === "waiting"}>
                    <Button
                      onPress={() => {
                        Clipboard.setString("__NGG_ORIGIN__/arcade#" + r().id);
                        say("Invite copied. Share it with a friend.");
                      }}
                    >
                      Copy invite
                    </Button>
                  </Show>
                  <For each={[0, 3, 6]}>
                    {(row) => (
                      <HStack gap="2">
                        <For each={[0, 1, 2]}>
                          {(col) => {
                            const i = row + col;
                            return (
                              <Button
                                w={80}
                                h={72}
                                bg="#39254d"
                                rounded="md"
                                accessibilityLabel={"Square " + (i + 1) + ", " + (r().board[i] ?? "empty")}
                                disabled={
                                  busy() || r().turn !== r().you || !!r().board[i] || r().status !== "playing"
                                }
                                onPress={() => void open(() => client.move(r(), i), false)}
                              >
                                {r().board[i] ?? "·"}
                              </Button>
                            );
                          }}
                        </For>
                      </HStack>
                    )}
                  </For>
                  <Show when={r().status === "finished"}>
                    <Button
                      disabled={busy() || r().rematch.includes(r().you)}
                      onPress={() => void open(() => client.rematch(r()), false)}
                    >
                      Rematch
                    </Button>
                  </Show>
                  <Button disabled={busy()} onPress={refresh}>
                    Refresh
                  </Button>
                  <Button disabled={busy()} onPress={leave} accessibilityLabel="Back to games">
                    Back to games
                  </Button>
                </Stack>
              )}
            </Show>
            <Text sx={{ color: "#f2caff" }}>{busy() ? "Connecting…" : message()}</Text>
          </Stack>
        </ScrollView>
      </SafeArea>
    </AppRoot>
  );
}
