-- Pure Lua compact JSON serializer (no external dependencies, cycle-safe)
local json = {}

local escape_map = {
  ["\\"] = "\\\\",
  ["\""] = "\\\"",
  ["\b"] = "\\b",
  ["\f"] = "\\f",
  ["\n"] = "\\n",
  ["\r"] = "\\r",
  ["\t"] = "\\t",
}

local function escape_str(s)
  return s:gsub('[%c"\\]', function(c)
    return escape_map[c] or string.format("\\u%04x", c:byte())
  end)
end

local function is_array(t)
  local count = 0
  local max_idx = 0
  for k, _ in pairs(t) do
    if type(k) ~= "number" or k < 1 or math.floor(k) ~= k then
      return false
    end
    if k > max_idx then max_idx = k end
    count = count + 1
  end
  return count == max_idx
end

local function encode_value(val, seen, depth)
  if depth > 24 then return "null" end
  local t = type(val)
  if val == nil then
    return "null"
  elseif t == "boolean" then
    return val and "true" or "false"
  elseif t == "number" then
    if val ~= val or val == math.huge or val == -math.huge then
      return "null"
    end
    return string.format("%.10g", val)
  elseif t == "string" then
    return "\"" .. escape_str(val) .. "\""
  elseif t == "table" then
    if seen[val] then return "null" end
    seen[val] = true
    local out = {}
    if is_array(val) then
      for i = 1, #val do
        out[i] = encode_value(val[i], seen, depth + 1)
      end
      seen[val] = nil
      return "[" .. table.concat(out, ",") .. "]"
    else
      local idx = 0
      for k, v in pairs(val) do
        if type(k) == "string" then
          local ev = encode_value(v, seen, depth + 1)
          idx = idx + 1
          out[idx] = "\"" .. escape_str(k) .. "\":" .. ev
        end
      end
      seen[val] = nil
      return "{" .. table.concat(out, ",") .. "}"
    end
  end
  return "null"
end

function json.encode(val)
  return encode_value(val, {}, 0)
end

return json
