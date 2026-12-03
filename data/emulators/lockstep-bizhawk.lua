-- Lockstep auto-tracking for BizHawk (2.9 or newer): GBA (mGBA core) and DS (melonDS core)
-- https://github.com/smiei/lockstep/blob/master/docs/auto-tracking.md
--
-- 1. In Lockstep: open the run, Settings > Auto-tracking from the game, choose
--    "Lua script" for your player and copy the three values below.
-- 2. Start BizHawk with lockstep-bizhawk-start.bat from the same page (put it next to
--    EmuHawk.exe), or with: EmuHawk.exe --socket_ip=<address> --socket_port=<port>
-- 3. In BizHawk: Tools > Lua Console, then Script > Open Script, and pick this file.
--
-- BizHawk connects to Lockstep itself. The script only reads the game's memory
-- and sends it when Lockstep asks for it; it never changes anything in the game.

local LOCKSTEP_HOST = "192.168.1.20" -- the computer running Lockstep (an IPv4 address)
local LOCKSTEP_PORT = 55356
local PAIR_CODE = "PASTE-CODE"

local EVERY_FRAMES = 2
local RETRY_FRAMES = 300 -- after a failed connection, try again after ~5 seconds
local RETRY_MAX_FRAMES = 3600 -- each further failure waits twice as long, up to ~1 minute
local ANSWER_TIMEOUT_MS = 1000

local paired = false
local frame = 0
local retry_at = 0
local retry_wait = RETRY_FRAMES

local function log(text)
  console.log("[Lockstep] " .. text)
end

-- BizHawk's socket is set up once per address; each setter reconnects
local function connect()
  local ok, err = pcall(function()
    comm.socketServerSetIp(LOCKSTEP_HOST)
    comm.socketServerSetPort(LOCKSTEP_PORT)
    comm.socketServerSetTimeout(ANSWER_TIMEOUT_MS)
  end)
  if not ok then
    if tostring(err):find("not initialized", 1, true) or tostring(err):find("NLua", 1, true) then
      -- BizHawk opens its connection only when started with it on the command line
      log("BizHawk was started without Lockstep's settings. Close BizHawk and open it with")
      log("lockstep-bizhawk-start.bat (Lockstep: Settings > Auto-tracking from the game), or start")
      log("EmuHawk.exe --socket_ip=" .. LOCKSTEP_HOST .. " --socket_port=" .. LOCKSTEP_PORT)
      retry_at = frame + RETRY_MAX_FRAMES
      return false
    end
    log("no connection to " .. LOCKSTEP_HOST .. ":" .. LOCKSTEP_PORT .. " (" .. tostring(err) .. "), next try in " .. math.floor(retry_wait / 60) .. " s")
    retry_at = frame + retry_wait
    retry_wait = math.min(retry_wait * 2, RETRY_MAX_FRAMES)
    return false
  end
  comm.socketServerSend("HELLO " .. PAIR_CODE .. " bizhawk\n")
  local answer = comm.socketServerResponse()
  if answer == "OK" then
    paired = true
    retry_wait = RETRY_FRAMES
    log("connected to Lockstep")
    return true
  end
  -- Waiting for the answer blocks the emulator too: wait longer after each failure
  log((answer == "NO" and "Lockstep refused the pairing code" or "no answer from Lockstep") .. ", next try in " .. math.floor(retry_wait / 60) .. " s")
  retry_at = frame + retry_wait
  retry_wait = math.min(retry_wait * 2, RETRY_MAX_FRAMES)
  return false
end

-- The bus each core offers: reading through it takes the games' own addresses
local bus = nil
local function find_bus()
  local domains = memory.getmemorydomainlist()
  local names = {}
  if type(domains) == "string" then
    for name in domains:gmatch("[^\n]+") do names[#names + 1] = name end
  else
    for _, name in pairs(domains) do names[#names + 1] = name end
  end
  for _, wanted in ipairs({ "System Bus", "ARM9 System Bus" }) do
    for _, name in ipairs(names) do
      if name == wanted then return name end
    end
  end
  return nil
end

-- Without a bus domain: the main RAM areas by their usual names
local AREAS = {
  { base = 0x02000000, size = 0x40000, names = { "EWRAM" } },
  { base = 0x03000000, size = 0x8000, names = { "IWRAM" } },
  { base = 0x08000000, size = 0x2000000, names = { "ROM" } },
  { base = 0x02000000, size = 0x1000000, mirror = 0x400000, names = { "Main RAM" } },
}

local function read_memory(address, length)
  bus = bus or find_bus()
  local ok, bytes = pcall(function()
    if bus then return memory.read_bytes_as_array(address, length, bus) end
    for _, area in ipairs(AREAS) do
      if address >= area.base and address + length <= area.base + area.size then
        local offset = address - area.base
        if area.mirror then offset = offset % area.mirror end
        return memory.read_bytes_as_array(offset, length, area.names[1])
      end
    end
    return nil
  end)
  if not ok then return nil end
  return bytes
end

local HEX = {}
for i = 0, 255 do HEX[i] = string.format("%02x", i) end

local function to_hex(bytes)
  local parts = {}
  for i = 1, #bytes do parts[i] = HEX[bytes[i]] end
  return table.concat(parts)
end

local function exchange()
  comm.socketServerSend("NEXT\n")
  local message = comm.socketServerResponse()
  if message == nil or message == "" then
    paired = false
    retry_at = frame + RETRY_FRAMES
    log("lost the connection to Lockstep")
    return
  end
  local hex_address, length = message:match("^READ (%x+) (%d+)$")
  if hex_address then
    local bytes = read_memory(tonumber(hex_address, 16), tonumber(length))
    if bytes and #bytes == tonumber(length) then
      comm.socketServerSend("DATA " .. hex_address .. " " .. to_hex(bytes) .. "\n")
    else
      comm.socketServerSend("FAIL " .. hex_address .. "\n")
    end
  end
end

log("script loaded, connecting to " .. LOCKSTEP_HOST .. ":" .. LOCKSTEP_PORT)
while true do
  frame = frame + 1
  if not paired then
    if frame >= retry_at then connect() end
  elseif frame % EVERY_FRAMES == 0 then
    exchange()
  end
  emu.frameadvance()
end
