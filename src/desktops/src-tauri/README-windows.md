# Checking or building Desktops on Windows

The app targets Linux; this is only for `cargo check`, `cargo build`, and `cargo test --no-run`
when the machine you are working on is Windows. The real build and the real behaviour belong on
Linux.

The default `x86_64-pc-windows-msvc` toolchain needs the Visual Studio C++ workload **and** the
Windows SDK, because it links with `link.exe` and the SDK import libraries. If the SDK is missing,
`link.exe` resolves to the Git for Windows `/usr/bin/link` and the build fails with
`link: extra operand`.

The `x86_64-pc-windows-gnu` toolchain ships its own MinGW CRT in the rustup `self-contained`
directory, so it can link without an external C toolchain. Two things matter:

1. Use the GNU toolchain as the **host**, not as a cross target. Build scripts and proc macros are
   compiled for the host, so a cross build still tries to run the MSVC linker.
2. Pass the linker flag through `CARGO_TARGET_..._RUSTFLAGS`. `rust-lld` resolves `-l` arguments as
   it walks the command line, so the `-L` search path has to be present before them; this variable
   also applies to build scripts.

```bash
export SELF="$(rustc +stable-x86_64-pc-windows-gnu --print sysroot)/lib/rustlib/x86_64-pc-windows-gnu/lib/self-contained"
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=rust-lld
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_RUSTFLAGS="-C link-self-contained=yes -L native=$(cygpath -w "$SELF")"

cd src-tauri
cargo +stable-x86_64-pc-windows-gnu check
cargo +stable-x86_64-pc-windows-gnu build
```

Limits of this setup, so nobody debugs the wrong thing:

- The produced window closes as soon as it opens, because this link has no working WebView2 host
  wiring. That says nothing about Linux, where the app runs normally.
- The unit-test binaries compile but can fail to start with `STATUS_ENTRYPOINT_NOT_FOUND`. Run
  `cargo test` on Linux (or with the MSVC toolchain) instead.
- Bundling (`npm run tauri build`) is Linux-only in practice.
