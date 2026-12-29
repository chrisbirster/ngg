export type Save = (state: unknown) => void;
export function el<T extends keyof HTMLElementTagNameMap>(tag: T, text = "", css = "") {
  const n = document.createElement(tag);
  n.className = css;
  n.textContent = text;
  return n;
}
export function button(label: string, action: () => void, css = "") {
  const n = el("button", label, css);
  n.type = "button";
  n.onclick = action;
  return n;
}
export function frame(host: HTMLElement, rules: string, reset: () => void) {
  const root = el("div", "", "ng-puzzle");
  const tools = el("div", "", "q-row");
  const info = el("strong");
  info.setAttribute("role", "status");
  const body = el("div", "", "q-body");
  tools.append(info, button("New round", reset, "q-new"));
  root.append(tools, el("p", rules), body);
  host.replaceChildren(root);
  return { body, info };
}
export function entry(body: HTMLElement, name: string, length: number, handler: (word: string) => void) {
  const form = el("form", "", "q-row");
  const input = el("input");
  input.setAttribute("aria-label", name);
  input.placeholder = name;
  input.maxLength = length;
  input.autocomplete = "off";
  input.autocapitalize = "off";
  input.spellcheck = false;
  const submit = el("button", "Enter");
  form.append(input, submit);
  body.append(form);
  form.onsubmit = (e) => {
    e.preventDefault();
    const value = input.value.trim().toUpperCase();
    input.value = "";
    if (value) handler(value);
    if (input.isConnected) input.focus();
  };
  return input;
}
export const object = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" ? (x as Record<string, unknown>) : {};
export function integer(value: unknown, max = 999999) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max ? value : 0;
}
