// Safe static Lua lexer & table parser for Factorio prototype definitions.
// NEVER executes arbitrary Lua code from untrusted mods.

use std::collections::HashMap;
use serde_json::{Map, Value};

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Ident(String),
    Str(String),
    Num(f64),
    Punct(String),
}

fn tokenize(src: &str) -> Vec<Token> {
    let chars: Vec<char> = src.chars().collect();
    let mut i = 0;
    let mut out = Vec::new();
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        // Comments
        if c == '-' && chars.get(i + 1) == Some(&'-') {
            i += 2;
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }
        // Strings
        if c == '"' || c == '\'' {
            let quote = c;
            i += 1;
            let mut s = String::new();
            while i < chars.len() && chars[i] != quote {
                if chars[i] == '\\' && i + 1 < chars.len() {
                    let esc = chars[i + 1];
                    match esc {
                        'n' => s.push('\n'),
                        'r' => s.push('\r'),
                        't' => s.push('\t'),
                        _ => s.push(esc),
                    }
                    i += 2;
                } else {
                    s.push(chars[i]);
                    i += 1;
                }
            }
            i += 1;
            out.push(Token::Str(s));
            continue;
        }
        // Numbers
        if c.is_ascii_digit() {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '.') {
                i += 1;
            }
            let text: String = chars[start..i].iter().collect();
            if let Ok(n) = text.parse::<f64>() {
                out.push(Token::Num(n));
            }
            continue;
        }
        // Identifiers
        if c.is_ascii_alphabetic() || c == '_' {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            out.push(Token::Ident(chars[start..i].iter().collect()));
            continue;
        }
        // Two-char punctuation
        if c == '.' && chars.get(i + 1) == Some(&'.') {
            out.push(Token::Punct("..".into()));
            i += 2;
            continue;
        }
        out.push(Token::Punct(c.to_string()));
        i += 1;
    }
    out
}

pub fn extract_prototypes(lua_src: &str) -> Vec<Value> {
    let tokens = tokenize(lua_src);
    let mut pos = 0;
    let mut protos = Vec::new();
    let locals: HashMap<String, Value> = HashMap::new();

    while pos + 3 < tokens.len() {
        if matches!(&tokens[pos], Token::Ident(s) if s == "data")
            && matches!(&tokens[pos + 1], Token::Punct(s) if s == ":")
            && matches!(&tokens[pos + 2], Token::Ident(s) if s == "extend")
        {
            pos += 3;
            let val = if matches!(tokens.get(pos), Some(Token::Punct(s)) if s == "(") {
                pos += 1;
                let v = parse_value(&tokens, &mut pos, &locals, 0);
                if matches!(tokens.get(pos), Some(Token::Punct(s)) if s == ")") {
                    pos += 1;
                }
                v
            } else {
                parse_value(&tokens, &mut pos, &locals, 0)
            };
            if let Some(Value::Array(items)) = val {
                for item in items {
                    if item.get("type").and_then(|v| v.as_str()).is_some()
                        && item.get("name").and_then(|v| v.as_str()).is_some()
                    {
                        protos.push(item);
                    }
                }
            }
            continue;
        }
        pos += 1;
    }
    protos
}

fn parse_table(tokens: &[Token], pos: &mut usize, locals: &HashMap<String, Value>, depth: usize) -> Option<Value> {
    if depth > 16 {
        return None;
    }
    let mut map = Map::new();
    let mut arr = Vec::new();
    let mut is_array = true;

    while *pos < tokens.len() {
        match &tokens[*pos] {
            Token::Punct(s) if s == "}" => {
                *pos += 1;
                break;
            }
            Token::Punct(s) if s == "," || s == ";" => {
                *pos += 1;
                continue;
            }
            Token::Ident(k) if matches!(tokens.get(*pos + 1), Some(Token::Punct(p)) if p == "=") => {
                let key = k.clone();
                *pos += 2;
                let val = parse_value(tokens, pos, locals, depth + 1).unwrap_or(Value::Null);
                map.insert(key, val);
                is_array = false;
            }
            _ => {
                let before = *pos;
                if let Some(v) = parse_value(tokens, pos, locals, depth + 1) {
                    arr.push(v);
                }
                if *pos == before {
                    *pos += 1;
                }
            }
        }
    }

    if is_array {
        Some(Value::Array(arr))
    } else {
        Some(Value::Object(map))
    }
}

fn parse_value(tokens: &[Token], pos: &mut usize, locals: &HashMap<String, Value>, depth: usize) -> Option<Value> {
    if depth > 18 {
        return None;
    }
    let tok = tokens.get(*pos)?.clone();
    match tok {
        Token::Str(s) => {
            *pos += 1;
            Some(Value::String(s))
        }
        Token::Num(n) => {
            *pos += 1;
            serde_json::Number::from_f64(n).map(Value::Number)
        }
        Token::Ident(id) => {
            *pos += 1;
            match id.as_str() {
                "true" => Some(Value::Bool(true)),
                "false" => Some(Value::Bool(false)),
                "nil" => Some(Value::Null),
                _ => locals.get(&id).cloned(),
            }
        }
        Token::Punct(p) if p == "{" => {
            *pos += 1;
            parse_table(tokens, pos, locals, depth + 1)
        }
        Token::Punct(p) if p == "-" => {
            *pos += 1;
            if let Some(Value::Number(n)) = parse_value(tokens, pos, locals, depth + 1) {
                n.as_f64().and_then(|f| serde_json::Number::from_f64(-f)).map(Value::Number)
            } else {
                None
            }
        }
        _ => None,
    }
}
