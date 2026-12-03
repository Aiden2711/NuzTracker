-- Lockstep auto-tracking for mGBA (0.10 or newer)
-- https://github.com/smiei/lockstep/blob/master/docs/auto-tracking.md
--
-- 1. In Lockstep: open the run, Settings > Auto-tracking from the game, choose
--    "Lua script" for your player and copy the three values below.
-- 2. In mGBA: Tools > Scripting..., then File > Load script, and pick this file.
--    Load the game first or afterwards, either works.
--
-- The script only reads the game's memory and sends it to Lockstep when
-- Lockstep asks for it. It never changes anything in the game.

local LOCKSTEP_HOST = "192.168.1.20" -- the computer running Lockstep
local LOCKSTEP_PORT = 55356
local PAIR_CODE = "PASTE-CODE"

local EVERY_FRAMES = 2 -- ask for work every this many frames
local RETRY_FRAMES = 300 -- after a failed connection, try again after ~5 seconds
local RETRY_MAX_FRAMES = 3600 -- each further failure waits twice as long, up to ~1 minute

local sock = nil
local paired = false
local waiting = false
local buffer = ""
local frame = 0
local retry_at = 0
local retry_wait = RETRY_FRAMES

local function log(text)
  console:log("[Lockstep] " .. text)
end

local function send(text)
  local at = 1
  while at <= #text do
    local last = sock:send(text, at)
    if not last then return false end
    at = last + 1
  end
  return true
end

local function disconnect(reason)
  if sock then log("disconnected: " .. tostring(reason)) end
  sock = nil
  paired = false
  waiting = false
  buffer = ""
  retry_at = frame + RETRY_FRAMES
end

-- A bus address and length -> the bytes, from whichever memory domain holds them
local function read_memory(address, length)
  if not emu then return nil end
  for _, domain in pairs(emu.memory) do
    local base = domain:base()
    if address >= base and address + length <= domain:bound() then
      return domain:readRange(address - base, length)
    end
  end
  return nil
end

local function to_hex(bytes)
  return (bytes:gsub(".", function(c) return string.format("%02x", string.byte(c)) end))
end

local function handle(message)
  if not paired then
    if message == "OK" then
      paired = true
      retry_wait = RETRY_FRAMES
      log("connected to Lockstep")
    else
      log("Lockstep refused the pairing code")
      disconnect("refused")
      retry_at = frame + RETRY_FRAMES * 6
    end
    waiting = false
    return
  end
  waiting = false
  local hex_address, length = message:match("^READ (%x+) (%d+)$")
  if hex_address then
    local address = tonumber(hex_address, 16)
    local bytes = read_memory(address, tonumber(length))
    if bytes then
      send("DATA " .. hex_address .. " " .. to_hex(bytes) .. "\n")
    else
      send("FAIL " .. hex_address .. "\n")
    end
  end
end

-- Lockstep's messages are "<length> <message>"
local function take_messages()
  while true do
    local space = buffer:find(" ", 1, true)
    if not space then return end
    local length = tonumber(buffer:sub(1, space - 1))
    if not length then
      disconnect("bad message")
      return
    end
    if #buffer < space + length then return end
    local message = buffer:sub(space + 1, space + length)
    buffer = buffer:sub(space + length + 1)
    handle(message)
  end
end

local function connect()
  local s, err = socket.connect(LOCKSTEP_HOST, LOCKSTEP_PORT)
  if not s then
    -- Connecting blocks the emulator until it fails: wait longer after each failure
    log("no connection to " .. LOCKSTEP_HOST .. ":" .. LOCKSTEP_PORT .. " (" .. tostring(err) .. "), next try in " .. math.floor(retry_wait / 60) .. " s")
    retry_at = frame + retry_wait
    retry_wait = math.min(retry_wait * 2, RETRY_MAX_FRAMES)
    return
  end
  sock = s
  buffer = ""
  waiting = true
  send("HELLO " .. PAIR_CODE .. " mgba\n")
end

local function on_frame()
  frame = frame + 1
  if not sock then
    if frame >= retry_at then connect() end
    return
  end
  if sock:hasdata() then
    local data, err = sock:receive(1048576)
    if not data then
      disconnect(err)
      return
    end
    buffer = buffer .. data
    take_messages()
  end
  if paired and not waiting and frame % EVERY_FRAMES == 0 then
    waiting = send("NEXT\n")
    if not waiting then disconnect("send failed") end
  end
end

callbacks:add("frame", on_frame)
log("script loaded, connecting to " .. LOCKSTEP_HOST .. ":" .. LOCKSTEP_PORT)
