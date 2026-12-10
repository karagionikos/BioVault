//! The test binary links Tauri, whose Windows code needs Common Controls v6: without that
//! manifest Windows refuses to start it (STATUS_ENTRYPOINT_NOT_FOUND). The app gets the manifest
//! from tauri-build; this embeds the same one in this crate's own executables, i.e. its test harness (MSVC
//! linker only; an rlib links nothing, so the app crate is unaffected).

fn main() {
    println!("cargo::rerun-if-changed=windows/tests.manifest");
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        let manifest =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("windows/tests.manifest");
        println!("cargo::rustc-link-arg=/MANIFEST:EMBED");
        println!(
            "cargo::rustc-link-arg=/MANIFESTINPUT:{}",
            manifest.display()
        );
    }
}
