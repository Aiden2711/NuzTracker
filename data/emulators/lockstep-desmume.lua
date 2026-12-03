-- Lockstep auto-tracking for DeSmuME (Windows, with Lua and LuaSocket): DS games
-- https://github.com/smiei/lockstep/blob/master/docs/auto-tracking.md
--
-- DeSmuME's Lua 5.1 has no network support of its own. It needs LuaSocket for
-- Lua 5.1 in the same architecture as DeSmuME (x86 or x64): socket/core.dll and
-- socket.lua next to DeSmuME.exe. The documentation above lists where to get it.
--
-- 1. In Lockstep: open the run, Settings > Auto-tracking from the game, choose
--    "Lua script" for your player and copy the three values below.
-- 2. In DeSmuME: Tools > Lua Scripting > New Lua Script Window, then Browse and Run.
--
-- The script only reads the game's memory and sends it when Lockstep asks for
-- it; it never changes anything in the game.

local LOCKSTEP_HOST = "192.168.1.20"
local LOCKSTEP_PORT = 55356
local PAIR_CODE = "PASTE-CODE"

local EVERY_FRAMES = 2
local RETRY_FRAMES = 300 -- after a failed connection, try again after ~5 seconds
local RETRY_MAX_FRAMES = 3600 -- each further failure waits twice as long, up to ~1 minute

local socket = require("socket")
local tcp = nil
local paired = false
local waiting = false
local buffer = ""
local frame = 0
local retry_at = 0
local retry_wait = RETRY_FRAMES

local function log(text)
  print("[Lockstep] " .. text)
end

local function disconnect(reason)
  if tcp then
    log("disconnected: " .. tostring(reason))
    tcp:close()
  end
  tcp = nil
  paired = false
  waiting = false
  buffer = ""
  retry_at = frame + RETRY_FRAMES
end

-- Sends everything, waiting briefly for a full send buffer
local function send(text)
  tcp:settimeout(1)
  local ok, err = tcp:send(text)
  tcp:settimeout(0)
  if not ok then disconnect(err) end
  return ok ~= nil
end

local HEX = {}
for i = 0, 255 do HEX[i] = string.format("%02x", i) end

local function read_hex(address, length)
  local ok, bytes = pcall(memory.readbyterange, address, length)
  if not ok or type(bytes) ~= "table" then return nil end
  local parts = {}
  for i = 1, length do
    local b = bytes[i]
    if b == nil then return nil end
    parts[i] = HEX[b]
  end
  return table.concat(parts)
end

local function handle(message)
  waiting = false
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
    return
  end
  local hex_address, length = message:match("^READ (%x+) (%d+)$")
  if hex_address then
    local hex = read_hex(tonumber(hex_address, 16), tonumber(length))
    if hex then send("DATA " .. hex_address .. " " .. hex .. "\n") else send("FAIL " .. hex_address .. "\n") end
  end
end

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
  local t = socket.tcp()
  t:settimeout(2)
  local ok, err = t:connect(LOCKSTEP_HOST, LOCKSTEP_PORT)
  if not ok then
    -- Connecting blocks the emulator until it fails: wait longer after each failure
    log("no connection to " .. LOCKSTEP_HOST .. ":" .. LOCKSTEP_PORT .. " (" .. tostring(err) .. "), next try in " .. math.floor(retry_wait / 60) .. " s")
    t:close()
    retry_at = frame + retry_wait
    retry_wait = math.min(retry_wait * 2, RETRY_MAX_FRAMES)
    return
  end
  t:settimeout(0)
  tcp = t
  waiting = true
  send("HELLO " .. PAIR_CODE .. " desmume\n")
end

local function on_frame()
  frame = frame + 1
  if not tcp then
    if frame >= retry_at then connect() end
    return
  end
  local data, err, partial = tcp:receive(65536)
  local got = data or partial
  if got and #got > 0 then
    buffer = buffer .. got
    take_messages()
  elseif err == "closed" then
    disconnect(err)
    return
  end
  if tcp and paired and not waiting and frame % EVERY_FRAMES == 0 then
    waiting = send("NEXT\n")
  end
end

emu.registerafter(on_frame)
log("script loaded, connecting to " .. LOCKSTEP_HOST .. ":" .. LOCKSTEP_PORT)
