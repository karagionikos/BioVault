//! Fractional indexes (docs/03): an entity's `order` is text that sorts among its siblings, and
//! there is always room between two keys, so moving one never renumbers the others.

use uuid::Uuid;

use crate::Result;

const DIGITS: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";

/// The order that puts an entity after `after` (`None`: first) among `siblings`, which come in
/// order and don't include the entity itself.
pub(crate) fn place(siblings: &[(Uuid, String)], after: Option<Uuid>) -> Result<String> {
    let at = match after {
        None => 0,
        Some(id) => {
            let before = siblings.iter().position(|(sibling, _)| *sibling == id);
            1 + before.ok_or("What it should follow isn't there any more.")?
        }
    };
    let low = at.checked_sub(1).map_or("", |i| siblings[i].1.as_str());
    Ok(between(
        low,
        siblings.get(at).map(|(_, order)| order.as_str()),
    ))
}

/// The order after every one of `siblings`.
pub(crate) fn last(siblings: &[(Uuid, String)]) -> String {
    between(siblings.last().map_or("", |(_, order)| order), None)
}

/// A key after `low` and before `high`. Two devices can give two siblings one key before they
/// sync: there's no room between those, so the new key goes after both.
fn between(low: &str, high: Option<&str>) -> String {
    let mut high = high
        .map(|h| h.trim_end_matches('0'))
        .filter(|h| *h > low)
        .map(str::as_bytes);
    let digit = |key: &[u8], i: usize| {
        let at = key.get(i).and_then(|c| DIGITS.iter().position(|d| d == c));
        at.unwrap_or(0)
    };
    let mut key = String::new();
    for i in 0.. {
        let lo = digit(low.as_bytes(), i);
        let next = match high {
            Some(h) => (lo + digit(h, i)).div_ceil(2),
            // At the end: one step on, so a long list's keys grow slowly.
            None if i < low.len() => lo + 1,
            None => DIGITS.len() / 2,
        };
        if next > lo && high.is_none_or(|h| next < digit(h, i)) && next < DIGITS.len() {
            key.push(DIGITS[next] as char);
            break;
        }
        key.push(DIGITS[lo] as char);
        if high.is_some_and(|h| digit(h, i) > lo) {
            high = None; // already before `high`
        }
    }
    key
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn there_is_always_room_between_two_keys() {
        // Always into the same gap, at the start, in the middle and at the end.
        let (mut first, mut middle, mut last) =
            (between("", None), "i".to_owned(), between("", None));
        for _ in 0..300 {
            let before = between("", Some(&first));
            assert!(before < first, "{before} {first}");
            first = before;
            let inside = between("h", Some(&middle));
            assert!(
                "h" < inside.as_str() && inside < middle,
                "{inside} {middle}"
            );
            middle = inside;
            let after = between(&last, None);
            assert!(after > last, "{after} {last}");
            last = after;
        }
        assert!(last.len() < 20, "{last}");
    }

    #[test]
    fn keys_that_tie_or_end_in_zero_still_get_one() {
        assert!(between("i", Some("i")).as_str() > "i");
        assert!(between("a", Some("a0")).as_str() > "a");
        assert!(between("a0", Some("a1")).as_str() > "a0");
        assert!(between("a0", Some("a1")).as_str() < "a1");
    }

    #[test]
    fn place_names_the_sibling_to_follow() {
        let ids: Vec<Uuid> = (0..3).map(|_| Uuid::now_v7()).collect();
        let siblings: Vec<_> = ids
            .iter()
            .copied()
            .zip(["a", "c", "e"].map(String::from))
            .collect();
        assert!(place(&siblings, None).unwrap().as_str() < "a");
        let second = place(&siblings, Some(ids[0])).unwrap();
        assert!("a" < second.as_str() && second.as_str() < "c", "{second}");
        assert!(place(&siblings, Some(ids[2])).unwrap().as_str() > "e");
        assert!(place(&siblings, Some(Uuid::now_v7())).is_err());
    }
}
