// Portraits supplied by the owner, matched to the full names already on the site.
// Keep this keyed by name so the saved admin ordering cannot attach the wrong photo.
const suppliedPortraits = {
  'Quách Xuân Thu': {src:'/team/xuan-thu.jpg', position:'66% 50%', scale:1},
  'Võ Phương Hồng Thảo': {src:'/team/hong-thao.jpg', position:'50% 64%', scale:1.55},
  'Võ Thị Ánh Sáng': {src:'/team/anh-sang.jpg', position:'50% 45%', scale:1},
  'Phạm Nông Ngọc Hà': {src:'/team/ngoc-ha.jpg', position:'50% 45%', scale:1},
  'Trần Thị Hằng Ny': {src:'/team/hang-ny.jpg', position:'50% 40%', scale:1}
}
export function teamPortrait(member) {
  if (/^https:\/\//.test(member.photo||'')) return {src:member.photo,position:'50% 50%',scale:1}
  return suppliedPortraits[member.name?.trim().normalize('NFC')] || null
}

// Names verified against the SEREINE Group 5 report. Roles and copy are proposed concept profiles.
export const proposedTeam = [
  {
    "name": "Quách Xuân Thu",
    "role": "Design direction",
    "bio": "A calm starting point: balanced proportions, useful pieces and a consistent visual language for the home.",
    "initials": "XT",
    "photo": "",
    "confirmed": false
  },
  {
    "name": "Võ Phương Hồng Thảo",
    "role": "Colour & material design",
    "bio": "A tactile approach to interiors, bringing warm neutrals, natural textures and considered contrasts together.",
    "initials": "HT",
    "photo": "",
    "confirmed": false
  },
  {
    "name": "Trần Thị Hằng Ny",
    "role": "Spatial & experience design",
    "bio": "Thoughtful spaces and intuitive ways to explore them, connecting the feeling of a room with everyday life.",
    "initials": "HN",
    "photo": "",
    "confirmed": false
  },
  {
    "name": "Võ Thị Ánh Sáng",
    "role": "Lighting & styling",
    "bio": "An eye for atmosphere: soft light, quiet details and layered compositions that help a room feel welcoming.",
    "initials": "AS",
    "photo": "",
    "confirmed": false
  },
  {
    "name": "Phạm Nông Ngọc Hà",
    "role": "Editorial & visual design",
    "bio": "Room stories, material studies and visual inspiration that make it easier to find a personal sense of home.",
    "initials": "NH",
    "photo": "",
    "confirmed": false
  }
]
