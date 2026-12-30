-- เปิด Path of Building PoE2 แบบไม่มีหน้าต่าง แล้วคำนวณทุกสกิลและทุกส่วนของสกิลในตัวละคร
-- รันโดย worker.cjs: cwd = โฟลเดอร์ PoB, ENGINE_DIR = โฟลเดอร์นี้

-- ตัวคำนวณไม่จำเป็นต้องรันโปรแกรมอื่นหรือเขียนไฟล์
os.execute, io.popen, os.remove, os.rename = nil, nil, function() end, function() end
local open = io.open
io.open = function(name, mode)
	if mode and mode:find("[wa+]") then return nil, "read only" end
	return open(name, mode)
end
print = function() end
io.read = function() end

package.path = "./lua/?.lua;./lua/?/init.lua;" .. package.path
package.cpath = "./?.dll"

local load = dofile
dofile = function(name)
	if name == "_SimpleGraphic.def.lua" then return load(ENGINE_DIR .. name) end
	return load(name)
end
arg = arg or {}
load(ENGINE_DIR .. "HeadlessWrapper.lua")
dofile = load
if __mainObject__.promptMsg then error(__mainObject__.promptMsg) end

local json = require("dkjson")
local STATS = {
	"TotalDPS", "CombinedDPS", "AverageDamage", "AverageHit", "Speed", "HitSpeed", "CritChance", "CritMultiplier", "HitChance",
	"TotalDotDPS", "TotalDot", "IgniteDPS", "PoisonDPS", "BleedDPS", "IgniteDuration", "PoisonDuration", "BleedDuration",
	"Cooldown", "Duration", "DurationSecondary", "CastRate",
}

local function pick(output)
	local r = {}
	for _, k in ipairs(STATS) do
		local v = output[k]
		if type(v) == "number" and v == v and v < math.huge and v > -math.huge then r[k] = v end
	end
	-- ความเร็วก่อนถูกคูลดาวน์จำกัด ของสกิลโจมตีอยู่แยกตามมือ
	local hand = output.MainHand or output.OffHand
	if not r.CastRate and type(hand) == "table" and type(hand.CastRate) == "number" then r.CastRate = hand.CastRate end
	return r
end

local loaded
local function load(xml)
	if loaded == xml then return end
	loaded = nil
	loadBuildFromXML(xml, "overlay")
	if __mainObject__.promptMsg then
		local message = __mainObject__.promptMsg
		__mainObject__.promptMsg = nil
		error(message)
	end
	loaded = xml
end

-- ทุกสกิลและทุกส่วนของสกิล
local function listJobs()
	local b, jobs = build, {}
	for gi, group in ipairs(b.skillsTab.socketGroupList) do
		if group.enabled and group.slotEnabled ~= false then
			for si, skill in ipairs(group.displaySkillList or {}) do
				local effect = skill.activeEffect
				local sets = effect.grantedEffect.statSets or {}
				local chosen = effect.srcInstance and effect.srcInstance.statSet and effect.srcInstance.statSet[effect.grantedEffect.id] or 1
				for k = 1, math.max(1, #sets) do
					table.insert(jobs, { gi = gi, si = si, k = k, id = effect.grantedEffect.id, name = effect.grantedEffect.name,
						part = #sets > 1 and sets[k].label or nil, src = effect.srcInstance,
						main = gi == b.mainSocketGroup and si == (group.mainActiveSkill or 1) and k == chosen })
				end
			end
		end
	end
	return jobs
end

-- mode CALCULATOR = ลองคำนวณโดยไม่แก้สถานะของตัวละคร ต้องใช้เมื่อมี override
local function measure(j, override, mode)
	local b = build
	local calcs, group, mainGroup = b.calcsTab.calcs, b.skillsTab.socketGroupList[j.gi], b.mainSocketGroup
	local oldActive, oldSet = group.mainActiveSkill, j.src and j.src.statSet
	b.mainSocketGroup, group.mainActiveSkill = j.gi, j.si
	if j.src then j.src.statSet = { [j.id] = j.k } end
	wipeGlobalCache()
	local ok, env = pcall(function()
		local e = calcs.initEnv(b, mode or "MAIN", override)
		calcs.perform(e)
		return e
	end)
	group.mainActiveSkill = oldActive
	if j.src then j.src.statSet = oldSet end
	b.mainSocketGroup = mainGroup
	return ok, env
end

local function calculate(xml)
	load(xml)
	local groups, jobs = build.skillsTab.socketGroupList, listJobs()
	local result = { skills = setmetatable({}, { __jsontype = "array" }) }
	local targets, persistent, duration, title, reference = {}, {}, {}, {}, nil
	for _, j in ipairs(jobs) do
		local ok, env = measure(j)
		local row = { key = j.gi .. ":" .. j.si .. ":" .. j.k, group = j.gi, id = j.id, name = j.name, part = j.part, main = j.main }
		title[j.gi] = title[j.gi] or j.name
		if ok then
			local main = env.player.mainSkill
			row.stats = pick(env.player.output)
			row.minion = env.minion and pick(env.minion.output) or nil
			row.got = main and main.activeEffect.grantedEffect.id
			row.disabled = main and main.activeEffect.statSet and main.activeEffect.statSet.skillFlags and main.activeEffect.statSet.skillFlags.disable or nil
			if main and main.skillTypes and main.skillTypes[SkillType.Persistent] then persistent[j.gi] = true end
			local time = row.stats.DurationSecondary or row.stats.Duration
			if time then duration[j.gi] = math.max(duration[j.gi] or 0, time) end
			j.hit, j.dot = row.stats.TotalDPS or 0, row.stats.TotalDotDPS or 0
			if row.got == j.id and not row.disabled and j.hit + j.dot > 0 then
				j.row = row
				row.without = {}
				table.insert(targets, j)
				if j.main or not reference or not reference.main and j.hit > reference.hit then reference = j end
			end
		else
			row.error = tostring(env)
		end
		table.insert(result.skills, row)
	end

	-- PoB นับบัฟ/ดีบัฟของทุกกลุ่มที่เปิดไว้แล้ว จึงวัดผลด้วยการปิดกลุ่มนั้นแล้วคำนวณใหม่
	-- คืนสัดส่วนดาเมจที่เหลือเมื่อไม่มีกลุ่มใน off: { ฮิต, DoT }
	local function without(j, off)
		for _, gi in ipairs(off) do groups[gi].enabled = false end
		local ok, env = measure(j)
		for _, gi in ipairs(off) do groups[gi].enabled = true end
		local main = ok and env.player.mainSkill
		if not main or main.activeEffect.grantedEffect.id ~= j.id then return nil end
		local o = env.player.output
		local function ratio(now, full)
			local r = full > 0 and (now or 0) / full or 1
			return r == r and r < math.huge and r or 1
		end
		return { ratio(o.TotalDPS, j.hit), ratio(o.TotalDotDPS, j.dot) }
	end
	local buffs = setmetatable({}, { __jsontype = "array" })
	for gi in ipairs(groups) do
		if title[gi] then
			local effect, shown = 0, nil
			for _, j in ipairs(targets) do
				local r = j.gi ~= gi and without(j, { gi })
				if r then
					local low = j.hit > 0 and r[1] or r[2]
					local gain = low > 0 and 1 / low - 1 or 0
					if math.abs(gain) > math.abs(effect) then effect = gain end
					if j == reference then shown = gain end
				end
			end
			if math.abs(effect) > 0.001 then
				table.insert(buffs, { group = gi, name = title[gi], effect = shown or effect, always = persistent[gi] or false, duration = duration[gi] })
			end
		end
	end
	-- บัฟที่ต้องกดใช้: วัดทุกแบบที่ขาดพร้อมกันได้ เพราะผลของหลายตัวคูณกันตรงๆ ไม่ได้ (เช่น ลดต้านทานเหมือนกัน)
	local timed = {}
	for _, x in ipairs(buffs) do if not x.always then table.insert(timed, x) end end
	table.sort(timed, function(x, y) return math.abs(x.effect) > math.abs(y.effect) end)
	while #timed > 5 do table.remove(timed).always = true end
	table.sort(timed, function(x, y) return x.group < y.group end)
	for mask = 1, 2 ^ #timed - 1 do
		local off = {}
		for k, x in ipairs(timed) do
			if math.floor(mask / 2 ^ (k - 1)) % 2 == 1 then table.insert(off, x.group) end
		end
		for _, j in ipairs(targets) do
			local own = false
			for _, gi in ipairs(off) do own = own or gi == j.gi end
			if not own then j.row.without[table.concat(off, ",")] = without(j, off) end
		end
	end
	for _, j in ipairs(targets) do if not next(j.row.without) then j.row.without = nil end end
	result.buffs = buffs
	return result
end

-- ไกลสุดที่แนะนำ (จำนวนจุดที่ต้องใช้)
local MAX_PATH = 8

local function array(t) return setmetatable(t or {}, { __jsontype = "array" }) end

-- ฟังก์ชันวัด DPS/EHP ของสกิล key เมื่อเปลี่ยนตัวละครตาม override
local function scorer(key)
	local job
	for _, j in ipairs(listJobs()) do if j.gi .. ":" .. j.si .. ":" .. j.k == key then job = j end end
	if not job then error("ไม่พบสกิล " .. key) end
	local function score(override)
		local ok, env = measure(job, override, "CALCULATOR")
		if not ok then return nil end
		-- สกิลหายไป เช่น ถอดของที่ให้สกิลนั้น
		local main = env.player.mainSkill
		if not main or main.activeEffect.grantedEffect.id ~= job.id then return nil end
		local o = env.player.output
		local m = env.minion and env.minion.output or {}
		return (o.TotalDPS or 0) + (o.TotalDotDPS or 0) + (m.TotalDPS or 0) + (m.TotalDotDPS or 0), o.TotalEHP or 0, env
	end
	local dps, ehp, env = score()
	if not dps then error("คำนวณสกิลนี้ไม่ได้") end
	return score, dps, ehp, env, job
end

-- สัดส่วนที่เปลี่ยนจาก before เป็น after
local function change(before, after)
	if before > 0 then return after / before - 1 end
	return after > 0 and 1 or 0
end

-- บรรทัดที่ PoB ยังไม่รองรับ (หรือรองรับบางส่วน) ผลของมันจึงไม่อยู่ในตัวเลข
local function unread(node)
	local lines = array()
	for i, m in ipairs(node.mods or {}) do
		if m.extra and node.sd and node.sd[i] then table.insert(lines, node.sd[i]) end
	end
	return lines
end

-- ผลของแต่ละจุดใน passive tree ต่อสกิลที่เลือก
local function tree(xml, key)
	load(xml)
	local score, dps, ehp, env = scorer(key)
	local spec = build.spec
	local granted = env.grantedPassives or {}
	local owned = setmetatable({}, { __jsontype = "array" })
	local nextUp = setmetatable({}, { __jsontype = "array" })
	local function row(node, override, sign, points, path)
		local d, e = score(override)
		if not d then return nil end
		return { name = node.dn, kind = node.type, ascendancy = node.ascendancyName, set = node.allocMode ~= 0 and node.allocMode or nil,
			points = points, path = path, unread = unread(node), stats = setmetatable({ unpack(node.sd or {}) }, { __jsontype = "array" }),
			dps = dps > 0 and (d - dps) / (sign > 0 and dps or math.max(d, 1e-9)) * sign or 0,
			ehp = ehp > 0 and (e - ehp) / (sign > 0 and ehp or math.max(e, 1e-9)) * sign or 0 }
	end
	for id, node in pairs(spec.nodes) do
		if (node.type == "Notable" or node.type == "Keystone") and node.modKey ~= "" and not granted[id] then
			if node.alloc then
				table.insert(owned, row(node, { removeNodes = { [node] = true } }, -1))
			elseif not node.ascendancyName and node.path and #node.path > 0 and (node.pathDist or 1000) <= MAX_PATH then
				local add, names = {}, setmetatable({}, { __jsontype = "array" })
				for i = #node.path, 1, -1 do
					add[node.path[i]] = true
					if node.path[i] ~= node then table.insert(names, node.path[i].dn) end
				end
				table.insert(nextUp, row(node, { addNodes = add }, 1, node.pathDist, names))
			end
		end
	end
	local after = score()
	if not after or math.abs(after - dps) > math.max(1, dps * 1e-6) then error("ค่าตั้งต้นเปลี่ยนระหว่างวัด") end
	return { base = dps, owned = owned, next = nextUp, used = (spec:CountAllocNodes()) }
end

function overlay_tree(xml, key)
	local ok, r = xpcall(function() return tree(xml, key) end, function(e) return debug.traceback(tostring(e)) end)
	return json.encode(ok and r or { error = r })
end

local function equipped()
	local tab, list = build.itemsTab, {}
	for _, slot in ipairs(tab.orderedSlots) do
		local item = tab.items[slot.selItemId]
		if item and item.base and not slot.inactive and (not slot.nodeId or build.spec.allocNodes[slot.nodeId]) then
			table.insert(list, { slot = slot, item = item })
		end
	end
	return list
end

-- ของแต่ละชิ้นและแต่ละ mod เพิ่ม DPS/EHP เท่าไร (เทียบกับตอนไม่มี)
local function gear(xml, key)
	load(xml)
	local score, dps, ehp, env = scorer(key)
	local rows = array()
	for _, x in ipairs(equipped()) do
		local name = x.slot.slotName
		local d, e = score({ repSlotName = name })
		local row = { slot = name, jewel = x.slot.nodeId and true or nil, name = x.item.title or x.item.name, base = x.item.baseName, rarity = x.item.rarity, mods = array(),
			set = x.slot.weaponSet, unused = (x.slot.weaponSet and x.slot.weaponSet ~= env.weaponSet) or nil,
			needed = (not d or (d == 0 and dps > 0)) or nil, dps = d and change(d, dps) or 0, ehp = d and change(e, ehp) or 0 }
		local raw = x.item:BuildRaw()
		-- สร้างใหม่จากข้อความแล้วต้องได้เท่าเดิม ไม่งั้นค่าของแต่ละ mod เชื่อไม่ได้
		local copy = new("Item"):Item(raw)
		local cd, ce = nil, nil
		if copy.base then cd, ce = score({ repSlotName = name, repItem = copy }) end
		local same = cd and math.abs(change(dps, cd)) < 0.0005 and math.abs(change(ehp, ce)) < 0.0005
		row.exact = same or false
		for i, line in ipairs(x.item.explicitModLines) do
			local mod = { unread = line.extra and true or nil, text = itemLib.applyRange(line.line, line.range or 0.5, line.valueScalar, line.corruptedRange) }
			if same and not (x.item.CheckModLineVariant and not x.item:CheckModLineVariant(line)) then
				local test = new("Item"):Item(raw)
				if test.explicitModLines[i] and test.explicitModLines[i].line == line.line then
					table.remove(test.explicitModLines, i)
					test:BuildAndParseRaw()
					local md, me = score({ repSlotName = name, repItem = test })
					if md then mod.dps, mod.ehp = change(md, dps), change(me, ehp) end
				end
			end
			table.insert(row.mods, mod)
		end
		table.insert(rows, row)
	end
	local after = score()
	if not after or math.abs(after - dps) > math.max(1, dps * 1e-6) then error("ค่าตั้งต้นเปลี่ยนระหว่างวัด") end
	return { items = rows }
end

local COMPARE = { "Life", "EnergyShield", "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist", "ChaosResist", "Spirit", "EffectiveMovementSpeedMod" }

-- ใส่ไอเทมจากข้อความในเกมแทนของเดิมในทุกช่องที่ใส่ได้
local function compare(xml, key, text)
	load(xml)
	local item = new("Item"):Item(text)
	local slots = array()
	if not item.base then return { slots = slots } end
	local score, dps, ehp, env = scorer(key)
	local tab = build.itemsTab
	local old = env.player.output
	for _, slot in ipairs(tab.orderedSlots) do
		if not slot.inactive and (not slot.nodeId or build.spec.allocNodes[slot.nodeId]) and (not slot.weaponSet or slot.weaponSet == env.weaponSet)
			and (slot.weaponSet or slot:IsShown()) and tab:IsItemValidForSlot(item, slot.slotName) then
			local d, e, new = score({ repSlotName = slot.slotName, repItem = item })
			local now = tab.items[slot.selItemId]
			local row = { slot = slot.slotName, jewel = slot.nodeId and true or nil, set = slot.weaponSet, replaces = now and (now.title or now.name) or nil, needed = not d or nil, stats = {}, short = array() }
			if d then
				local o = new.player.output
				row.dps, row.ehp = change(dps, d), change(ehp, e)
				for _, k in ipairs(COMPARE) do
					local diff = (o[k] or 0) - (old[k] or 0)
					if math.abs(diff) > 0.001 then row.stats[k] = diff end
				end
				for _, a in ipairs({ "Str", "Dex", "Int" }) do
					local need, have = o["Req" .. a], o[a]
					if type(need) == "number" and type(have) == "number" and need > have then
						table.insert(row.short, { name = a, need = need, have = have })
					end
				end
			end
			table.insert(slots, row)
		end
	end
	return { name = item.title or item.name, slots = slots }
end

-- โค้ดต้องกลับเป็นเหมือนเดิมหลังลองทุกแบบ
local function unchanged(score, dps, ehp)
	local d, e = score()
	if not d or math.abs(d - dps) > math.max(1, dps * 1e-6) or math.abs(e - ehp) > math.max(1, ehp * 1e-6) then error("ค่าตั้งต้นเปลี่ยนระหว่างวัด") end
end

-- ลองรูนทุกตัวที่ใส่ได้ในแต่ละช่องของของที่ใส่อยู่
local function runes(xml, key)
	load(xml)
	local score, dps, ehp, env = scorer(key)
	local db, level = build.data.itemMods.Runes, build.characterLevel or 100
	local all, used, rows = equipped(), {}, array()
	-- รูนบางตัวใส่ได้จำกัดจำนวนต่อตัวละคร
	local function limit(name)
		for _, m in pairs(db[name] or {}) do if m.limit then return m.limitId or name, m.limit end end
	end
	local function count(name, by)
		local id = limit(name)
		if id then used[id] = (used[id] or 0) + by end
	end
	for _, x in ipairs(all) do for i = 1, x.item.itemSocketCount or 0 do count(x.item.runes[i] or "None", 1) end end
	for _, x in ipairs(all) do
		local item, slot = x.item, x.slot.slotName
		if (item.itemSocketCount or 0) > 0 and not (x.slot.weaponSet and x.slot.weaponSet ~= env.weaponSet) then
			local raw = item:BuildRaw()
			local function with(i, name)
				local copy = new("Item"):Item(raw)
				if not copy.base then return nil end
				if i then
					copy.runes[i] = name
					copy:UpdateRunes()
					copy:BuildAndParseRaw()
				end
				return score({ repSlotName = slot, repItem = copy })
			end
			local cd, ce = with()
			local same = cd and math.abs(change(dps, cd)) < 0.0005 and math.abs(change(ehp, ce)) < 0.0005
			local valid = build.itemsTab:GetValidRunesForItem(item)
			local lines, bound = {}, {}
			for _, r in ipairs(valid) do lines[r.name], bound[r.name] = r.lines, r.isSocketBound end
			local done = {}
			for i = 1, item.itemSocketCount do
				local now = item.runes[i] or "None"
				local row = { slot = slot, item = item.title or item.name, socket = i, rune = now ~= "None" and now or nil, stats = array(lines[now] and now ~= "None" and lines[now] or {}),
					exact = same or false, bound = bound[now] or nil, options = array() }
				if done[now] then
					row.dps, row.ehp, row.options = done[now].dps, done[now].ehp, done[now].options
				elseif same then
					local d, e = with(i, "None")
					if d then row.dps, row.ehp = change(d, dps), change(e, ehp) end
					count(now, -1)
					for _, r in ipairs(valid) do
						local id, max = limit(r.name)
						local fits = r.name ~= "None" and r.name ~= now and (r.req or 0) <= level and not r.isSocketBound and not bound[now] and not (id and (used[id] or 0) >= max)
						if fits and item.corrupted then
							fits = false
							for _, m in pairs(db[r.name] or {}) do fits = fits or m.canSocketInCorruptedSanctified end
						end
						if fits then
							local rd, re = with(i, r.name)
							if rd then
								local a, b = change(dps, rd), change(ehp, re)
								if a > 0.0005 or b > 0.0005 then table.insert(row.options, { name = r.name, stats = array(r.lines), dps = a, ehp = b, limited = id and true or nil }) end
							end
						end
					end
					count(now, 1)
					done[now] = row
				end
				table.insert(rows, row)
			end
		end
	end
	unchanged(score, dps, ehp)
	return { sockets = rows }
end

-- support ที่ใส่อยู่ช่วยเท่าไร และตัวอื่นที่ใส่แทนได้
local function supports(xml, key)
	load(xml)
	local score, dps, ehp, env, job = scorer(key)
	local tab, level = build.skillsTab, build.characterLevel or 100
	local gems, active = tab.socketGroupList[job.gi].gemList, env.player.mainSkill
	local skills = { active }
	for _, s in ipairs(env.minion and env.minion.activeSkillList or {}) do table.insert(skills, s) end
	local function isSupport(g) return g.enabled and g.gemData and g.gemData.grantedEffect.support end
	local function clash(a, b)
		if a.id == b.id or a.plusVersionOf == b.id or b.plusVersionOf == a.id then return true end
		for _, x in ipairs(a.gemFamily or {}) do for _, y in ipairs(b.gemFamily or {}) do if x == y then return true end end end
		return false
	end
	local owned, index, lineage = array(), {}, {}
	for _, g in ipairs(tab.socketGroupList) do
		for _, gem in ipairs(g.gemList) do if isSupport(gem) and gem.gemData.grantedEffect.isLineage then lineage[gem.gemData.name] = true end end
	end
	local function describe(gem) return array(gem.grantedEffect.description and { gem.grantedEffect.description } or {}) end
	for i, gem in ipairs(gems) do
		if isSupport(gem) then
			gem.enabled = false
			local d, e = score()
			gem.enabled = true
			table.insert(owned, { name = gem.gemData.name, stats = describe(gem.gemData), needed = (not d or (d == 0 and dps > 0)) or nil, dps = d and change(d, dps) or 0, ehp = d and change(e, ehp) or 0 })
			table.insert(index, i)
		end
	end
	local function instance(gem)
		return { level = tab:ProcessGemLevel(gem), quality = 0, count = 1, enabled = true, enableGlobal1 = true, enableGlobal2 = true, gemId = gem.id, nameSpec = gem.name, skillId = gem.grantedEffectId, gemData = gem }
	end
	-- วางแทนช่อง i หรือเพิ่มช่องใหม่เมื่อ i = nil
	local function try(gem, i)
		local at, old = i or #gems + 1, i and gems[i]
		gems[at] = instance(gem)
		local d, e = score()
		gems[at] = old
		if d then return change(dps, d), change(ehp, e) end
	end
	local found = {}
	for _, gem in pairs(build.data.gems) do
		local effect = gem.grantedEffect
		local need = effect.levels and effect.levels[1] and effect.levels[1].levelRequirement or 0
		if effect.support and not effect.fromItem and not effect.fromTree and not effect.legacy and not effect.hidden and need <= level and not (effect.isLineage and lineage[gem.name]) then
			local fits = false
			for _, s in ipairs(skills) do fits = fits or calcLib.canGrantedEffectSupportActiveSkill(effect, s) end
			local blocked = {}
			for k, i in ipairs(index) do
				if gems[i].gemData.grantedEffect.id == effect.id then fits = false end
				if clash(gems[i].gemData.grantedEffect, effect) then table.insert(blocked, k) end
			end
			-- ชนกับสองตัวขึ้นไป เปลี่ยนช่องเดียวไม่พอ
			if fits and #blocked < 2 then
				local d, e = try(gem, blocked[1] and index[blocked[1]])
				if d and (d > 0.0005 or e > 0.0005) then table.insert(found, { gem = gem, only = blocked[1], dps = d, ehp = e }) end
			end
		end
	end
	-- ลองแทนทีละช่องเฉพาะตัวที่ดีที่สุด
	local keep, options = {}, array()
	for _, goal in ipairs({ "dps", "ehp" }) do
		table.sort(found, function(a, b) return a[goal] == b[goal] and a.gem.id < b.gem.id or a[goal] > b[goal] end)
		for i = 1, math.min(#found, goal == "dps" and 25 or 10) do if found[i][goal] > 0.0005 then keep[found[i]] = true end end
	end
	for _, f in ipairs(found) do
		if keep[f] then
			local row = { name = f.gem.name, stats = describe(f.gem), lineage = f.gem.grantedEffect.isLineage and true or nil, swaps = array() }
			if not f.only then row.add = { dps = f.dps, ehp = f.ehp } end
			for k, i in ipairs(index) do
				if not f.only or f.only == k then
					local d, e = f.dps, f.ehp
					if not f.only then d, e = try(f.gem, i) end
					if d then table.insert(row.swaps, { replaces = owned[k].name, dps = d, ehp = e }) end
				end
			end
			table.insert(options, row)
		end
	end
	unchanged(score, dps, ehp)
	return { owned = owned, options = options }
end

-- จุด ascendancy: ที่มีอยู่ช่วยเท่าไร และจุดอื่นในสายเดียวกันถ้าย้ายแต้มไป
local ASCENDANCY_POINTS = 8
local function ascendancy(xml, key)
	load(xml)
	local score, dps, ehp, env = scorer(key)
	local spec = build.spec
	local class = spec.curAscendClassBaseName
	local _, used = spec:CountAllocNodes()
	local owned, options, mine, branches = array(), array(), {}, {}
	for _, node in pairs(spec.nodes) do
		if node.ascendancyName == class and node.type ~= "AscendClassStart" and not (node.isGrantedPassive and node.isFreeAllocate) then table.insert(mine, node) end
	end
	table.sort(mine, function(a, b) return a.id < b.id end)
	for _, node in ipairs(mine) do
		if node.alloc then
			local set, size, main = {}, 0, node
			for _, d in ipairs(node.depends or { node }) do
				if d.alloc and d.ascendancyName == class then
					set[d] = true
					size = size + (d.isMultipleChoiceOption and 0 or 1)
					if d.type == "Notable" then main = d end
				end
			end
			table.insert(branches, { set = set, size = size, name = main.dn })
			local d, e = score({ removeNodes = { [node] = true } })
			table.insert(owned, { unread = unread(node), name = node.dn, small = node.type ~= "Notable" and node.type ~= "Keystone" or nil, stats = array({ unpack(node.sd or {}) }),
				needed = (not d or (d == 0 and dps > 0)) or nil, dps = d and change(d, dps) or 0, ehp = d and change(e, ehp) or 0 })
		end
	end
	local free = math.max(0, ASCENDANCY_POINTS - used)
	-- ชุดจุดที่ถอนแล้วแต้มพอ เอาเฉพาะชุดที่เล็กที่สุด (ถอนทีละสาย ถ้าไม่พอค่อยสองสาย)
	local function plans(need)
		if need <= 0 then return { { set = {}, name = nil } } end
		local list = {}
		local function add(set, size, name)
			if size < need then return end
			for _, p in ipairs(list) do
				local inside = true
				for n in pairs(p.set) do inside = inside and set[n] end
				if inside then return end
			end
			table.insert(list, { set = set, size = size, name = name })
		end
		local order = { unpack(branches) }
		table.sort(order, function(a, b) return a.size < b.size end)
		for _, b in ipairs(order) do add(b.set, b.size, b.name) end
		if #list == 0 then
			for i = 1, #order do for k = i + 1, #order do
				local set, size = {}, 0
				for _, b in ipairs({ order[i], order[k] }) do for n in pairs(b.set) do if not set[n] then set[n], size = true, size + (n.isMultipleChoiceOption and 0 or 1) end end end
				add(set, size, order[i].name .. " + " .. order[k].name)
			end end
		end
		return list
	end
	for _, node in ipairs(mine) do
		if not node.alloc and (node.type == "Notable" or node.type == "Keystone") and node.path and #node.path > 0 and node.pathDist < 1000 then
			local add, names, cost = {}, array(), 0
			for i = #node.path, 1, -1 do
				local n = node.path[i]
				add[n] = true
				cost = cost + (n.isMultipleChoiceOption and 0 or 1)
				if n ~= node then table.insert(names, n.dn) end
			end
			local row = { unread = unread(node), name = node.dn, points = cost, path = names, choice = (node.isMultipleChoiceVariant or node.isMultipleChoice) and true or nil, stats = array({ unpack(node.sd or {}) }), swaps = array() }
			for _, plan in ipairs(plans(cost - free)) do
				-- ทางไปต้องยังต่อกับจุดที่เหลือ
				local linked = false
				for _, n in ipairs(node.path[#node.path].linked or {}) do linked = linked or (n.alloc and not plan.set[n]) end
				if linked then
					local d, e = score({ addNodes = add, removeNodes = next(plan.set) and plan.set or nil })
					if d then table.insert(row.swaps, { replaces = plan.name, dps = change(dps, d), ehp = change(ehp, e) }) end
				end
			end
			if #row.swaps > 0 then table.insert(options, row) end
		end
	end
	unchanged(score, dps, ehp)
	return { class = spec.curAscendClassName, used = used, max = ASCENDANCY_POINTS, owned = owned, options = options }
end

-- jewel: mod ไหนช่วยสกิลนี้ และเม็ดที่ดีสุดจาก mod ค่ากลางใส่ช่องไหนแล้วได้เท่าไร
local JEWELS = { { base = "Ruby", tag = "strjewel" }, { base = "Emerald", tag = "dexjewel" }, { base = "Sapphire", tag = "intjewel" } }
local function jewels(xml, key)
	load(xml)
	local score, dps, ehp = scorer(key)
	local tab, spec = build.itemsTab, build.spec
	local function make(base, lines)
		local raw = "Rarity: RARE\nTest\n" .. base .. "\nImplicits: 0"
		for _, l in ipairs(lines) do raw = raw .. "\n{range:0.5}" .. l end
		local item = new("Item"):Item(raw)
		return item.base and item or nil
	end
	local sockets, free = {}, {}
	for id, slot in pairs(tab.sockets) do
		local node = spec.nodes[id]
		if node and node.type == "Socket" and not slot.inactive then
			if node.alloc then table.insert(sockets, { node = node, slot = slot })
			elseif node.path and #node.path > 0 then table.insert(free, { node = node, slot = slot }) end
		end
	end
	table.sort(sockets, function(a, b) return a.node.id < b.node.id end)
	table.sort(free, function(a, b) return a.node.pathDist == b.node.pathDist and a.node.id < b.node.id or a.node.pathDist < b.node.pathDist end)
	-- วัด mod ทีละตัวในช่องใหม่ จึงไม่ขึ้นกับ jewel ที่ใส่อยู่
	local at = free[1]
	if not at then return { mods = array(), sockets = array(), used = #sockets } end
	local mods, blank = array(), {}
	for _, j in ipairs(JEWELS) do
		local d, e = score({ addNodes = { [at.node] = true }, repSlotName = at.slot.slotName, repItem = make(j.base, {}) })
		blank[j.base] = { d or dps, e or ehp }
	end
	for id, m in pairs(build.data.itemMods.Jewel) do
		if not m.nodeType and (m.type == "Prefix" or m.type == "Suffix") then
			local on = array()
			for _, j in ipairs(JEWELS) do
				for i, tag in ipairs(m.weightKey) do
					if tag == j.tag then if m.weightVal[i] > 0 then table.insert(on, j.base) end break end
				end
			end
			if #on > 0 then
				local lines = { unpack(m) }
				local item = make(on[1], lines)
				local d, e
				if item then d, e = score({ addNodes = { [at.node] = true }, repSlotName = at.slot.slotName, repItem = item }) end
				if d then
					local a, b = change(blank[on[1]][1], d), change(blank[on[1]][2], e)
					if a > 0.0005 or b > 0.0005 then table.insert(mods, { id = id, text = array(lines), type = m.type, group = m.group, jewels = on, dps = a, ehp = b }) end
				end
			end
		end
	end
	-- เม็ดที่ดีสุดของแต่ละสี: prefix 2 + suffix 2 ที่ช่วยเป้าหมายมากสุด
	local best = {}
	for _, goal in ipairs({ "dps", "ehp" }) do
		table.sort(mods, function(a, b) return a[goal] == b[goal] and a.id < b.id or a[goal] > b[goal] end)
		for _, j in ipairs(JEWELS) do
			local lines, count, groups = array(), { Prefix = 0, Suffix = 0 }, {}
			for _, m in ipairs(mods) do
				local fits = false
				for _, b in ipairs(m.jewels) do fits = fits or b == j.base end
				if fits and m[goal] > 0.0005 and count[m.type] < 2 and not groups[m.group] then
					count[m.type], groups[m.group] = count[m.type] + 1, true
					for _, l in ipairs(m.text) do table.insert(lines, l) end
				end
			end
			if #lines > 0 then table.insert(best, { goal = goal, base = j.base, lines = lines, item = make(j.base, lines) }) end
		end
	end
	local rows = array()
	local function try(x, points)
		local now = tab.items[x.slot.selItemId]
		local row = { name = now and (now.title or now.name) or nil, base = now and now.baseName or nil, points = points, path = array(), unread = array(), ideas = array() }
		for _, l in ipairs(now and now.explicitModLines or {}) do if l.extra then table.insert(row.unread, l.line) end end
		row.grants = array()
		for _, l in ipairs(now and now.enchantModLines or {}) do
			local name = l.line:match("^Allocates (.+)$")
			local node = name and spec.tree.notableMap[name:lower()]
			if node then
				table.insert(row.grants, name .. ": " .. table.concat(node.sd or {}, " · "))
				for _, u in ipairs(unread(node)) do table.insert(row.unread, u) end
			end
		end
		local override = { repSlotName = x.slot.slotName }
		if points then
			override.addNodes = {}
			for i = #x.node.path, 1, -1 do
				override.addNodes[x.node.path[i]] = true
				if x.node.path[i] ~= x.node then table.insert(row.path, x.node.path[i].dn) end
			end
		elseif now then
			local d, e = score(override)
			row.needed = (not d or (d == 0 and dps > 0)) or nil
			row.dps, row.ehp = d and change(d, dps) or 0, d and change(e, ehp) or 0
		end
		for _, b in ipairs(best) do
			if b.item and tab:IsItemValidForSlot(b.item, x.slot.slotName) then
				override.repItem = b.item
				local d, e = score(override)
				if d then table.insert(row.ideas, { goal = b.goal, base = b.base, stats = b.lines, dps = change(dps, d), ehp = change(ehp, e) }) end
			end
		end
		table.insert(rows, row)
	end
	for _, x in ipairs(sockets) do try(x) end
	for _, x in ipairs(free) do if x.node.pathDist <= MAX_PATH then try(x, x.node.pathDist) end end
	unchanged(score, dps, ehp)
	return { mods = mods, sockets = rows, used = #sockets }
end

local OPS = { ascendancy = ascendancy, jewels = jewels, skills = calculate, tree = tree, gear = gear, compare = compare, runes = runes, supports = supports }
function overlay_run(op, xml, key, text)
	local ok, r = xpcall(function() return OPS[op](xml, key, text) end, function(e) return debug.traceback(tostring(e)) end)
	return json.encode(ok and r or { error = r })
end
