// Build inside a disposable, pinned Sting workspace while its public packages are bootstrapping.
import { execFileSync as run } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  dir = join(root, ".build/sting-ngg");
const revision = "566271eb3607a6a8674c4cb3b9a310b6e4c1d456";
const origin = process.env.NGG_NATIVE_ORIGIN || "https://ngg-arcade.vortexlabs.workers.dev";
if (!["https://ngg.gg", "https://ngg-arcade.vortexlabs.workers.dev"].includes(origin))
  throw new Error("Use a deployed NGG origin.");
const command = (cmd, args) => run(cmd, args, { cwd: dir, stdio: "inherit" });
if (!existsSync(join(dir, ".git"))) {
  mkdirSync(dir, { recursive: true });
  command("git", ["init", "-q"]);
  command("git", [
    "fetch",
    "--depth=1",
    process.env.STING_SOURCE
      ? resolve(process.env.STING_SOURCE)
      : "https://github.com/chrisbirster/stingjs.git",
    revision
  ]);
  command("git", ["checkout", "-q", "--detach", revision]);
}
if (run("git", ["rev-parse", "HEAD"], { cwd: dir }).toString().trim() !== revision)
  throw new Error("Sting revision mismatch");
const app = join(dir, "examples/ngg"),
  src = join(app, "src");
rmSync(app, { recursive: true, force: true });
if (!existsSync(join(dir, "node_modules/.bin/vite")))
  command("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"]);
cpSync(join(dir, "examples/hello-world"), app, { recursive: true });
for (const path of [
  "android/app/src/androidTest",
  "android/app/src/main/java/run/stingjs/helloworld/BenchmarkActivity.kt"
])
  rmSync(join(app, path), { recursive: true, force: true });
const load = (p) => readFileSync(join(root, "mobile", p), "utf8").replaceAll("__NGG_ORIGIN__", origin);
const patch = (p, f) => writeFileSync(join(app, p), f(readFileSync(join(app, p), "utf8")));
writeFileSync(join(src, "App.tsx"), load("src/App.tsx"));
mkdirSync(join(src, "shared"), { recursive: true });
for (const name of ["arcade.ts", "client.ts"]) cpSync(join(root, "shared", name), join(src, "shared", name));
patch("tsconfig.json", (s) =>
  s.replace('"noEmit": true', '"noEmit": true,"allowImportingTsExtensions":true')
);
patch("package.json", (s) => s.replace("@stingjs/example-hello-world", "@ngg/native"));
patch("android/app/build.gradle.kts", (s) =>
  s
    .replaceAll("run.stingjs.helloworld", "gg.ngg.arcade")
    .replace("dependencies {", 'dependencies {\n    implementation("com.squareup.okhttp3:okhttp:4.12.0")')
    .replace(/\s*signingConfig = .*\n/, "\n")
    .replace(/\s*\/\/ Physical benchmark[^\n]*\n\s*\/\/ identity[^\n]*\n\s*\/\/ Release[^\n]*\n/, "\n")
    .replace(/\s*assets.srcDir\("[^"]*benchmark[^"]*"\)/, "")
);
patch("android/app/src/main/AndroidManifest.xml", (s) =>
  s
    .replace(/<activity\s+android:name=".BenchmarkActivity"[^>]*\/>/, "")
    .replace(
      "<application",
      '<uses-permission android:name="android.permission.INTERNET" />\n    <application'
    )
    .replace("StingJS Hello World", "NGG Arcade")
);
patch("android/app/src/main/java/run/stingjs/helloworld/MainActivity.kt", (s) =>
  s
    .replace("package run.stingjs.helloworld", "package gg.ngg.arcade")
    .replace("DeviceModule(),", "ArcadeModule(),")
    .replace(/.*(?:FilesystemModule|DeviceModule|HapticsModule).*\n/g, "")
);
writeFileSync(join(app, "android/app/src/main/java/ArcadeModule.kt"), load("ArcadeModule.kt"));
patch(
  "ios/StingHelloWorld/AppDelegate.swift",
  (s) =>
    s
      .replace("DeviceModule(),", "ArcadeModule(),")
      .replace(/.*(?:FilesystemModule|StingDevice|StingFilesystem|StingHaptics|HapticsModule).*\n/g, "") +
    "\n" +
    load("Arcade.swift")
);
patch("ios/StingHelloWorld.xcodeproj/project.pbxproj", (s) =>
  s
    .replaceAll("com.stingjs.helloworld", "gg.ngg.arcade")
    .replaceAll("examples/hello-world", "examples/ngg")
    .replaceAll("PRODUCT_NAME =", 'INFOPLIST_KEY_CFBundleDisplayName = "NGG Arcade"; PRODUCT_NAME =')
    .replace(
      "npm run build --workspace @stingjs/example-hello-world",
      "cd examples/ngg && ../../node_modules/.bin/vite build"
    )
);
for (const [tool, args] of [
  ["tsc", ["--noEmit"]],
  ["vite", ["build"]]
])
  run(join(dir, "node_modules/.bin", tool), args, { cwd: app, stdio: "inherit" });
console.log("NGG native JS bundle and app hosts:", app);
