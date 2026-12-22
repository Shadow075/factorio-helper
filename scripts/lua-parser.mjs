// Safe Static Lua Lexer & Table AST Extractor for Factorio Prototypes.
// NEVER executes Lua code — purely tokenizes and parses static `data:extend(...)` tables,
// top-level `local` table/scalar bindings, and common Factorio prototype expressions.

/**
 * @typedef {{ type: string, value: string, line: number }} Token
 */

export function tokenizeLua(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    // Comments
    if (ch === '-' && source[i + 1] === '-') {
      i += 2;
      if (source[i] === '[' && (source[i + 1] === '[' || source[i + 1] === '=')) {
        let eqCount = 0;
        let j = i + 1;
        while (source[j] === '=') { eqCount++; j++; }
        if (source[j] === '[') {
          i = j + 1;
          const close = ']' + '='.repeat(eqCount) + ']';
          const endIdx = source.indexOf(close, i);
          if (endIdx === -1) break;
          for (let k = i; k < endIdx; k++) if (source[k] === '\n') line++;
          i = endIdx + close.length;
          continue;
        }
      }
      while (i < len && source[i] !== '\n') i++;
      continue;
    }
    // Long bracket strings
    if (ch === '[' && (source[i + 1] === '[' || source[i + 1] === '=')) {
      let eqCount = 0;
      let j = i + 1;
      while (source[j] === '=') { eqCount++; j++; }
      if (source[j] === '[') {
        i = j + 1;
        const close = ']' + '='.repeat(eqCount) + ']';
        const endIdx = source.indexOf(close, i);
        const end = endIdx === -1 ? len : endIdx;
        let val = source.slice(i, end);
        for (const c of val) if (c === '\n') line++;
        if (val.startsWith('\n')) val = val.slice(1);
        tokens.push({ type: 'string', value: val, line });
        i = endIdx === -1 ? len : endIdx + close.length;
        continue;
      }
    }
    // Quoted strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let val = '';
      while (i < len && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < len) {
          const next = source[i + 1];
          if (next === 'n') { val += '\n'; i += 2; }
          else if (next === 'r') { val += '\r'; i += 2; }
          else if (next === 't') { val += '\t'; i += 2; }
          else if (next === '\\') { val += '\\'; i += 2; }
          else if (next === quote) { val += quote; i += 2; }
          else { val += next; i += 2; }
        } else {
          if (source[i] === '\n') line++;
          val += source[i++];
        }
      }
      i++;
      tokens.push({ type: 'string', value: val, line });
      continue;
    }
    // Numbers
    if ((ch >= '0' && ch <= '9') || (ch === '.' && source[i + 1] >= '0' && source[i + 1] <= '9')) {
      let start = i;
      if (ch === '0' && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
        i += 2;
        while (i < len && /[0-9a-fA-F]/.test(source[i])) i++;
      } else {
        while (i < len && /[0-9.]/.test(source[i])) i++;
        if (source[i] === 'e' || source[i] === 'E') {
          i++;
          if (source[i] === '+' || source[i] === '-') i++;
          while (i < len && /[0-9]/.test(source[i])) i++;
        }
      }
      tokens.push({ type: 'number', value: source.slice(start, i), line });
      continue;
    }
    // Identifiers & keywords
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < len && /[a-zA-Z0-9_]/.test(source[i])) i++;
      const value = source.slice(start, i);
      tokens.push({ type: 'ident', value, line });
      continue;
    }
    // Multi-char punctuation
    if (ch === '.' && source[i + 1] === '.') {
      tokens.push({ type: 'punct', value: '..', line });
      i += 2;
      continue;
    }
    if ((ch === '=' || ch === '~' || ch === '<' || ch === '>') && source[i + 1] === '=') {
      tokens.push({ type: 'punct', value: ch + '=', line });
      i += 2;
      continue;
    }
    tokens.push({ type: 'punct', value: ch, line });
    i++;
  }
  return tokens;
}

const KNOWN_CONSTANTS = {
  kg: 1000,
  kJ: 1000,
  MJ: 1e6,
  GJ: 1e9,
  kW: 1000,
  MW: 1e6,
  GW: 1e9,
  second: 60,
  minute: 3600,
  hour: 216000,
};

/**
 * Extracts all static prototype table objects passed to `data:extend(...)`
 * and also records direct `data.raw["type"]["name"]` mutations.
 */
export function extractLuaPrototypes(source) {
  const tokens = tokenizeLua(source);
  const prototypes = [];
  const locals = new Map();
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset];
  const next = () => tokens[pos++];
  const match = (type, value) => {
    const t = tokens[pos];
    if (t && t.type === type && (value === undefined || t.value === value)) {
      pos++;
      return t;
    }
    return null;
  };

  function skipBalanced(open, close) {
    let depth = 1;
    while (pos < tokens.length && depth > 0) {
      const t = next();
      if (t.type === 'punct' && t.value === open) depth++;
      else if (t.type === 'punct' && t.value === close) depth--;
    }
  }

  function parseTable(depth = 0) {
    if (depth > 16) {
      skipBalanced('{', '}');
      return null;
    }
    const entries = [];
    const obj = {};
    let isArray = true;
    let arrayIdx = 1;

    while (pos < tokens.length) {
      if (match('punct', '}')) break;
      if (match('punct', ',') || match('punct', ';')) continue;

      const t = peek();
      if (!t) break;

      // Keyed: [expr] = val
      if (t.type === 'punct' && t.value === '[') {
        pos++;
        const keyVal = parseExpr(depth + 1);
        match('punct', ']');
        if (match('punct', '=')) {
          const val = parseExpr(depth + 1);
          if (keyVal !== undefined && keyVal !== null && typeof keyVal !== 'object') {
            obj[String(keyVal)] = val;
            isArray = false;
          }
          continue;
        }
      }

      // Keyed: ident = val
      if (t.type === 'ident' && peek(1)?.type === 'punct' && peek(1)?.value === '=') {
        const key = next().value;
        next(); // '='
        const val = parseExpr(depth + 1);
        obj[key] = val;
        isArray = false;
        continue;
      }

      // Positional element
      const val = parseExpr(depth + 1);
      if (val !== undefined) {
        entries.push(val);
        obj[String(arrayIdx++)] = val;
      }
      // Avoid infinite loop if nothing consumed
      if (tokens[pos] === t) pos++;
    }

    if (isArray) return entries;
    if (entries.length === 0) return obj;
    return obj;
  }

  function parseAtom(depth = 0) {
    const t = peek();
    if (!t) return undefined;

    if (t.type === 'number') {
      pos++;
      return Number(t.value);
    }
    if (t.type === 'string') {
      pos++;
      return t.value;
    }
    if (t.type === 'ident') {
      if (t.value === 'true') { pos++; return true; }
      if (t.value === 'false') { pos++; return false; }
      if (t.value === 'nil') { pos++; return null; }
      if (t.value === 'function') {
        pos++;
        // skip function(...) ... end safely
        let fnDepth = 1;
        while (pos < tokens.length && fnDepth > 0) {
          const ft = next();
          if (ft.type === 'ident' && (ft.value === 'function' || ft.value === 'if' || ft.value === 'for' || ft.value === 'while' || ft.value === 'repeat')) fnDepth++;
          else if (ft.type === 'ident' && (ft.value === 'end' || ft.value === 'until')) fnDepth--;
        }
        return undefined;
      }

      const name = next().value;
      // Handle property/method chain e.g. table.deepcopy(x) or foo.bar
      let chain = name;
      while (peek()?.type === 'punct' && (peek().value === '.' || peek().value === ':')) {
        const op = next().value;
        const prop = peek()?.type === 'ident' ? next().value : '';
        chain += op + prop;
      }
      // Handle call arguments
      if (peek()?.type === 'punct' && peek().value === '(') {
        pos++;
        const args = [];
        while (pos < tokens.length && !(peek()?.type === 'punct' && peek().value === ')')) {
          const before = pos;
          const arg = parseExpr(depth + 1);
          if (arg !== undefined) args.push(arg);
          match('punct', ',');
          if (pos === before) pos++;
        }
        match('punct', ')');
        if (chain === 'table.deepcopy' && args.length > 0) return args[0];
        if (chain === 'tostring' && args.length > 0) return String(args[0]);
        return undefined;
      }
      if (peek()?.type === 'punct' && peek().value === '{') {
        pos++;
        const tbl = parseTable(depth + 1);
        if (chain === 'table.deepcopy') return tbl;
        return undefined;
      }
      if (locals.has(chain)) return locals.get(chain);
      if (chain in KNOWN_CONSTANTS) return KNOWN_CONSTANTS[chain];
      return undefined;
    }
    if (t.type === 'punct' && t.value === '{') {
      pos++;
      return parseTable(depth + 1);
    }
    if (t.type === 'punct' && t.value === '(') {
      pos++;
      const v = parseExpr(depth + 1);
      match('punct', ')');
      return v;
    }
    if (t.type === 'punct' && t.value === '-') {
      pos++;
      const v = parseAtom(depth + 1);
      return typeof v === 'number' ? -v : undefined;
    }
    if (t.type === 'punct' && t.value === 'not') {
      pos++;
      const v = parseAtom(depth + 1);
      return v !== undefined ? !v : undefined;
    }
    return undefined;
  }

  function parseExpr(depth = 0) {
    if (depth > 20) return undefined;
    let left = parseAtom(depth);

    while (pos < tokens.length) {
      const op = peek();
      if (!op) break;
      if (op.type === 'punct' && (op.value === '+' || op.value === '-' || op.value === '*' || op.value === '/' || op.value === '..')) {
        pos++;
        const right = parseAtom(depth + 1);
        if (op.value === '..' && left !== undefined && right !== undefined) {
          left = String(left) + String(right);
        } else if (typeof left === 'number' && typeof right === 'number') {
          if (op.value === '+') left += right;
          else if (op.value === '-') left -= right;
          else if (op.value === '*') left *= right;
          else if (op.value === '/') left = right !== 0 ? left / right : left;
        } else if (op.value === '*' && (typeof left === 'number' || typeof right === 'number')) {
          left = undefined;
        } else {
          left = undefined;
        }
        continue;
      }
      if (op.type === 'ident' && (op.value === 'or' || op.value === 'and')) {
        pos++;
        const right = parseAtom(depth + 1);
        if (op.value === 'or') left = left !== undefined && left !== null && left !== false ? left : right;
        else left = left ? right : left;
        continue;
      }
      break;
    }
    return left;
  }

  // Scan top-level statements
  while (pos < tokens.length) {
    const t = peek();
    if (!t) break;

    // Track `local foo = "bar"` or `local foo = 123` for icon/constant resolution
    if (t.type === 'ident' && t.value === 'local' && peek(1)?.type === 'ident' && peek(2)?.type === 'punct' && peek(2)?.value === '=') {
      pos++;
      const varName = next().value;
      next(); // '='
      const val = parseExpr(0);
      if (val !== undefined && val !== null && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) {
        locals.set(varName, val);
      }
      continue;
    }

    // Match `data:extend( ... )` or `data:extend{ ... }`
    if (
      t.type === 'ident' && t.value === 'data' &&
      peek(1)?.type === 'punct' && peek(1)?.value === ':' &&
      peek(2)?.type === 'ident' && peek(2)?.value === 'extend'
    ) {
      pos += 3;
      let parsed = null;
      if (match('punct', '(')) {
        parsed = parseExpr(0);
        match('punct', ')');
      } else if (match('punct', '{')) {
        parsed = parseTable(0);
      }
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && !Array.isArray(item) && typeof item.type === 'string' && typeof item.name === 'string') {
            prototypes.push(item);
          }
        }
      }
      continue;
    }

    // Also match `data.raw["type"]["name"] = { ... }` or `data.raw.recipe["name"] = { ... }`
    if (
      t.type === 'ident' && t.value === 'data' &&
      peek(1)?.type === 'punct' && peek(1)?.value === '.' &&
      peek(2)?.type === 'ident' && peek(2)?.value === 'raw'
    ) {
      const save = pos;
      pos += 3;
      let rawType = null;
      let rawName = null;
      if (match('punct', '.')) {
        rawType = peek()?.type === 'ident' ? next().value : null;
      } else if (match('punct', '[')) {
        rawType = parseExpr(0);
        match('punct', ']');
      }
      if (rawType && match('punct', '[')) {
        rawName = parseExpr(0);
        match('punct', ']');
      } else if (rawType && match('punct', '.')) {
        rawName = peek()?.type === 'ident' ? next().value : null;
      }
      if (rawType && rawName && match('punct', '=')) {
        const val = parseExpr(0);
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          val.type = val.type || String(rawType);
          val.name = val.name || String(rawName);
          prototypes.push(val);
          continue;
        }
      }
      // If it was a field mutation like data.raw.recipe["iron-plate"].energy_required = 3.2
      pos = save + 1;
      continue;
    }

    pos++;
  }

  return prototypes;
}

/**
 * Parses Factorio `.cfg` locale file (INI-style sections `[item-name]`, `[recipe-name]`, etc.)
 */
export function parseLocaleCfg(content) {
  const result = {};
  let section = '';
  const clean = content.replace(/^\uFEFF/, '');
  for (const rawLine of clean.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim();
      if (!result[section]) result[section] = {};
      continue;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0 && section) {
      const key = line.slice(0, eqIdx).trim();
      const value = line.slice(eqIdx + 1).trim();
      result[section][key] = value;
    }
  }
  return result;
}
