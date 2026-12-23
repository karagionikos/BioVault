//! SPECTER2 (int8 ONNX) fingerprints on ONNX Runtime via `ort` (docs/08-ml.md §1).
//! tract was tried first (Spike 0): correct (cosine 0.998) but 33 s per abstract on the desktop,
//! because it runs the int8 MatMulInteger ops without optimized kernels.

use std::{path::Path, sync::LazyLock};

use ort::{environment::Environment, session::Session, value::Tensor};
use sha2::{Digest, Sha256};
use tokenizers::{Tokenizer, TruncationParams};

use crate::Result;

/// Reads papers, findings and leads.
pub const PROXIMITY: &str = "specter2-proximity-int8.onnx";
/// Reads what you search for.
pub const QUERY: &str = "specter2-adhoc_query-int8.onnx";
const TOKENIZER: &str = "tokenizer.json";
const MAX_TOKENS: usize = 512;

/// The files this build was made for: any other is refused, so every device compares alike (F20).
const SUMS: &str = include_str!("../../../../models/SHA256SUMS");

fn sum_of(file: &str) -> &'static str {
    let mut lines = SUMS.lines().filter_map(|line| line.split_once("  "));
    let line = lines.find(|(_, name)| *name == file);
    line.expect("models/SHA256SUMS lists every model file").0
}

/// What a fingerprint in the vault says it was made by.
pub fn model() -> &'static str {
    sum_of(PROXIMITY)
}

/// Whether the files are there. `Specter::load` says whether they're the right ones.
pub fn installed(dir: &Path) -> bool {
    [PROXIMITY, QUERY, TOKENIZER]
        .iter()
        .all(|file| dir.join(file).is_file())
}

/// A model file's bytes, checked: what is loaded is what was checked.
fn read(dir: &Path, file: &str) -> Result<Vec<u8>> {
    let bytes = std::fs::read(dir.join(file))?;
    match format!("{:x}", Sha256::digest(&bytes)) == sum_of(file) {
        true => Ok(bytes),
        false => Err(format!("{file} isn't the file this version of BioVault uses.").into()),
    }
}

/// ONNX Runtime allows one environment per process, so whoever is first makes it and the others
/// wait for it.
static ENVIRONMENT: LazyLock<std::result::Result<Environment, String>> =
    LazyLock::new(|| ort::init().build().map_err(|e| e.to_string()));

pub struct Specter {
    tokenizer: Tokenizer,
    session: Session,
}

impl Specter {
    /// Loads `PROXIMITY` or `QUERY` from `dir`, with the tokenizer both use.
    pub fn load(dir: &Path, file: &str) -> Result<Self> {
        let mut tokenizer = Tokenizer::from_bytes(read(dir, TOKENIZER)?)?;
        tokenizer.with_truncation(Some(TruncationParams {
            max_length: MAX_TOKENS,
            ..Default::default()
        }))?;
        let environment = ENVIRONMENT.as_ref().map_err(|e| e.clone())?;
        let session = Session::builder(environment)?.commit_from_memory(&read(dir, file)?)?;
        Ok(Self { tokenizer, session })
    }

    /// The text's fingerprint (768 floats, unit length) and how many tokens it used.
    pub fn fingerprint(&mut self, text: &str) -> Result<(Vec<f32>, usize)> {
        let encoding = self.tokenizer.encode(text, true)?;
        let n = encoding.len();
        let ids: Vec<i64> = encoding.get_ids().iter().map(|&id| id.into()).collect();
        let mask: Vec<i64> = encoding
            .get_attention_mask()
            .iter()
            .map(|&m| m.into())
            .collect();
        let outputs = self.session.run(ort::inputs![
            "input_ids" => Tensor::from_array(([1, n], ids))?,
            "attention_mask" => Tensor::from_array(([1, n], mask))?,
        ])?;
        let mut v = outputs["embedding"].try_extract_tensor::<f32>()?.1.to_vec();
        let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
        v.iter_mut().for_each(|x| *x /= norm);
        Ok((v, n))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The sample abstract and its fp32 fingerprint, written by ml/src/export_specter2.py.
    fn sample() -> Result<(String, Vec<f32>)> {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("../../fixtures/sample_abstract.json"))?;
        let text = fixture["text"]
            .as_str()
            .ok_or("fixture: no text")?
            .to_owned();
        let reference = serde_json::from_value::<Vec<f32>>(fixture["fingerprint_fp32"].clone())?;
        let norm = reference.iter().map(|x| x * x).sum::<f32>().sqrt();
        Ok((text, reference.iter().map(|x| x / norm).collect()))
    }

    /// Runs in CI: a placeholder fixture would otherwise only show up as a wrong number on the phone.
    #[test]
    fn fixture_holds_a_text_and_a_full_fingerprint() {
        let (text, reference) = sample().unwrap();
        assert!(text.contains("[SEP]"));
        assert_eq!(reference.len(), 768);
    }

    #[test]
    #[ignore = "needs the exported model in models/ (run ml/src/export_specter2.py)"]
    fn int8_matches_fp32_reference() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../models");
        let (text, reference) = sample().unwrap();
        let mut specter = Specter::load(&dir, PROXIMITY).unwrap();
        let (fingerprint, _) = specter.fingerprint(&text).unwrap();
        let cosine: f32 = fingerprint.iter().zip(&reference).map(|(a, b)| a * b).sum();
        assert_eq!(fingerprint.len(), 768);
        assert!(cosine >= 0.99, "cosine {cosine}");
    }
    #[test]
    fn a_file_that_does_not_match_its_checksum_is_refused() {
        let dir = std::env::temp_dir().join(format!("biovault-{}", uuid::Uuid::now_v7()));
        std::fs::create_dir(&dir).unwrap();
        assert!(!installed(&dir));
        for file in [PROXIMITY, QUERY, TOKENIZER] {
            std::fs::write(dir.join(file), "not the model").unwrap();
        }
        assert!(installed(&dir));
        let refused = Specter::load(&dir, PROXIMITY).err().unwrap().to_string();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(refused.contains("isn't the file"), "{refused}");
    }
}
