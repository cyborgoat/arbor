use std::{env, fs, path::Path};

pub(crate) fn check(file: &str, imports: &[&str], declarations: &[String]) {
    let mut generated = String::from("// Generated from Rust IPC types. See AGENTS.md.\n");
    if !imports.is_empty() {
        generated.push('\n');
        for import in imports {
            generated.push_str(import);
            generated.push('\n');
        }
    }
    for declaration in declarations {
        generated.push_str(&format!("\nexport {declaration}\n"));
    }

    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../src/lib")
        .join(file);
    if env::var_os("ARBOR_UPDATE_CONTRACTS").is_some() {
        fs::write(path, generated).unwrap();
    } else {
        assert_eq!(
            fs::read_to_string(path).unwrap(),
            generated,
            "Run the contract generation command in AGENTS.md for {file}"
        );
    }
}
