// Арсенал: реальное оружие, цены, награды за убийство и характеристики.
// Номера (id) не меняются — по ним хост и игроки понимают друг друга.
// rate — секунд между выстрелами, dmg — урон в корпус, mag — патронов в магазине,
// reload — секунд на перезарядку, speed — скорость бега (м/с), reward — $ за убийство.
export const ARSENAL = [
  { id: 0, name: "AK-47", kind: "rifle", price: 2700, reward: 300, rate: 0.1, dmg: 27, mag: 30, reload: 2.4, speed: 4.9, auto: true, model: "ak", sound: "gun_ak" },
  { id: 1, name: "AWP", kind: "sniper", price: 4750, reward: 100, rate: 1.45, dmg: 115, mag: 5, reload: 3.0, speed: 4.3, scope: true, model: "awp", sound: "gun_awp" },
  { id: 2, name: "M9", kind: "knife", price: 0, reward: 1500, rate: 0.38, dmg: 55, mag: 0, reload: 0, speed: 5.8, model: "m9" },
  { id: 3, name: "Бабочка", kind: "knife", price: 0, reward: 1500, rate: 0.31, dmg: 45, mag: 0, reload: 0, speed: 5.8, model: "butterfly" },
  { id: 4, name: "Desert Eagle", kind: "pistol", price: 700, reward: 300, rate: 0.25, dmg: 53, mag: 7, reload: 2.1, speed: 5.4, model: "deagle", sound: "gun_deagle" },
  { id: 5, name: "Glock-17", kind: "pistol", price: 200, reward: 300, rate: 0.15, dmg: 28, mag: 20, reload: 2.2, speed: 5.6, model: "glock", sound: "gun_glock" },
  { id: 6, name: "P250", kind: "pistol", price: 300, reward: 300, rate: 0.16, dmg: 38, mag: 13, reload: 2.2, speed: 5.6, model: "p250", sound: "gun_p250" },
  { id: 7, name: "USP-S", kind: "pistol", price: 200, reward: 300, rate: 0.17, dmg: 35, mag: 12, reload: 2.2, speed: 5.6, model: "usp", sound: "gun_silent" },
  { id: 8, name: "Five-SeveN", kind: "pistol", price: 500, reward: 300, rate: 0.15, dmg: 32, mag: 20, reload: 2.2, speed: 5.6, model: "fiveseven", sound: "gun_fiveseven" },
  { id: 9, name: "Револьвер .357", kind: "pistol", price: 600, reward: 300, rate: 0.5, dmg: 70, mag: 6, reload: 2.3, speed: 5.4, model: "revolver", sound: "gun_revolver" },
  { id: 10, name: "CZ75-Auto", kind: "pistol", price: 500, reward: 100, rate: 0.1, dmg: 30, mag: 12, reload: 2.7, speed: 5.6, auto: true, model: "cz75", sound: "gun_cz75" },
  { id: 11, name: "M4A1", kind: "rifle", price: 3100, reward: 300, rate: 0.09, dmg: 25, mag: 30, reload: 3.1, speed: 5.0, auto: true, model: "m4", sound: "gun_m4" },
  { id: 12, name: "MP5", kind: "smg", price: 1500, reward: 600, rate: 0.075, dmg: 22, mag: 30, reload: 2.6, speed: 5.3, auto: true, model: "mp5", sound: "gun_mp5" },
  { id: 13, name: "P90", kind: "smg", price: 2350, reward: 300, rate: 0.07, dmg: 20, mag: 50, reload: 3.3, speed: 5.2, auto: true, model: "p90", sound: "gun_p90" },
  { id: 14, name: "UZI", kind: "smg", price: 1050, reward: 600, rate: 0.065, dmg: 21, mag: 32, reload: 2.6, speed: 5.4, auto: true, model: "uzi", sound: "gun_uzi" },
  { id: 15, name: "Remington 870", kind: "shotgun", price: 1050, reward: 900, rate: 0.9, dmg: 22, mag: 8, reload: 3.2, speed: 5.0, pellets: 9, model: "remington", sound: "gun_shotgun" },
  { id: 16, name: "Steyr Scout", kind: "sniper", price: 1700, reward: 300, rate: 1.25, dmg: 75, mag: 10, reload: 3.0, speed: 5.2, scope: true, model: "scout", sound: "gun_scout" },
  { id: 17, name: "M249", kind: "heavy", price: 5200, reward: 300, rate: 0.08, dmg: 26, mag: 100, reload: 5.7, speed: 4.3, auto: true, model: "m249", sound: "gun_m249" },
]
// снаряжение в магазине (id от 100)
export const GEAR = [
  { id: 100, name: "Бронежилет", price: 650 },
  { id: 101, name: "Бронежилет + шлем", price: 1000 },
  { id: 102, name: "Дымовая граната", price: 300 },
  { id: 103, name: "Слеповая граната", price: 200 },
]
export const PRIMARY = ["rifle", "smg", "sniper", "shotgun", "heavy"]
export const isPrimary = (id) => PRIMARY.includes(ARSENAL[id]?.kind)
export const isPistol = (id) => ARSENAL[id]?.kind === "pistol"
// пистолет по умолчанию: у «Прилива» Glock, у «Искры» USP-S
export const defaultPistol = (side) => (side ? 7 : 5)
// разделы магазина
export const SHOP = [
  ["Пистолеты", [5, 7, 6, 8, 10, 9, 4]],
  ["Пистолеты-пулемёты", [14, 12, 13]],
  ["Винтовки", [0, 11]],
  ["Снайперские", [16, 1]],
  ["Дробовик и пулемёт", [15, 17]],
  ["Снаряжение", [100, 101, 102, 103]],
]
// деньги
export const MONEY = { start: 800, max: 16000, win: 3250, loss: 1400, lossStep: 500, lossMax: 3400, buyTime: 15 }
