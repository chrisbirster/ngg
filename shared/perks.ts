export const wardrobe = [
  { sku: "bongo", symbol: "🐱", name: "Bongo Jr.", cost: 25 },
  { sku: "palm", symbol: "🌴", name: "Palm reader", cost: 45 },
  { sku: "comet", symbol: "☄️", name: "Hot streak", cost: 60 },
  { sku: "planet", symbol: "🪐", name: "Cosmic cat", cost: 80 },
  { sku: "crown", symbol: "👑", name: "Meme royalty", cost: 110 },
  { sku: "trophy", symbol: "🏆", name: "GG legend", cost: 150 }
] as const;
export const packs = [
  { quantity: 100, cents: 199 },
  { quantity: 350, cents: 499 }
] as const;
export const badges = [
  { id: "first", label: "First serve", hint: "Finish a match against another member.", coins: 25 },
  { id: "win", label: "Clutch", hint: "Win a match against another member.", coins: 30 },
  { id: "mix", label: "Channel surfer", hint: "Finish matches in three different games.", coins: 50 },
  { id: "five", label: "Regular", hint: "Play five different opponents.", coins: 75 }
] as const;
