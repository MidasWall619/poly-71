// Backdrops for the doll, in its 300 by 460 frame. Plain shapes, so they stay light.
export interface Scene {
  id: string;
  name: string;
  draw: (k: string) => string;
}

const sky = (k: string, top: string, bottom: string) =>
  `<defs><linearGradient id="${k}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="300" height="460" fill="url(#${k}s)"/>`;
const stars = (n: number, seed: number, color = '#ffffff') => {
  let s = seed,
    out = '';
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < n; i++) out += `<circle cx="${(r() * 300).toFixed(1)}" cy="${(r() * 300).toFixed(1)}" r="${(0.6 + r() * 1.4).toFixed(2)}" fill="${color}" opacity="${(0.5 + r() * 0.5).toFixed(2)}"/>`;
  return out;
};

export const SCENES: Scene[] = [
  {
    id: 'meadow',
    name: 'Meadow',
    draw: k =>
      sky(k, '#9fd8f2', '#e6f6ff') +
      '<ellipse cx="70" cy="70" rx="40" ry="14" fill="#ffffff" opacity=".85"/><ellipse cx="96" cy="62" rx="26" ry="14" fill="#ffffff" opacity=".85"/><ellipse cx="236" cy="110" rx="34" ry="11" fill="#ffffff" opacity=".8"/>' +
      '<path d="M0 330Q80 290 160 320T300 312V460H0Z" fill="#7cc26a"/><path d="M0 380Q100 350 200 372T300 366V460H0Z" fill="#5faa52"/>' +
      [30, 64, 236, 270, 110, 196].map((x, i) => `<circle cx="${x}" cy="${400 + (i % 3) * 14}" r="3.4" fill="${['#ffffff', '#f7a6c4', '#f2c12e'][i % 3]}"/>`).join(''),
  },
  {
    id: 'plain',
    name: 'Plain',
    draw: () => '<rect width="300" height="460" fill="#f3eef5"/>',
  },
  {
    id: 'checker',
    name: 'Y2K checker',
    draw: k =>
      `<defs><pattern id="${k}c" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#ffb3dd"/><rect width="20" height="20" fill="#c8a2ff"/><rect x="20" y="20" width="20" height="20" fill="#c8a2ff"/></pattern></defs><rect width="300" height="460" fill="url(#${k}c)"/>` +
      [
        [40, 60],
        [250, 90],
        [60, 250],
        [240, 300],
        [150, 30],
      ]
        .map(([x, y]) => `<path d="M${x} ${y - 12}l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#ffffff" opacity=".9"/>`)
        .join(''),
  },
  {
    id: 'stars',
    name: 'Starry night',
    draw: k => sky(k, '#141a3a', '#3a2a6a') + stars(70, 7) + '<circle cx="236" cy="70" r="26" fill="#fff6d6"/><circle cx="248" cy="62" r="24" fill="#1d2248"/><path d="M0 380Q150 350 300 380V460H0Z" fill="#232a4a"/>',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    draw: k => sky(k, '#ff7a8a', '#ffd27a') + '<circle cx="150" cy="300" r="60" fill="#fff1b8" opacity=".9"/><path d="M0 330H300V460H0Z" fill="#7a4a8a"/><path d="M0 346H300M30 362H270M70 378H230" stroke="#ffd27a" stroke-width="3" opacity=".5"/>',
  },
  {
    id: 'city',
    name: 'City at night',
    draw: k => {
      let b = '',
        x = 0,
        s = 3;
      const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      while (x < 300) {
        const w = 26 + r() * 30,
          h = 120 + r() * 170;
        b += `<rect x="${x.toFixed(1)}" y="${(400 - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${r() > 0.5 ? '#2a2550' : '#332c5e'}"/>`;
        for (let wy = 410 - h; wy < 390; wy += 16)
          for (let wx = x + 5; wx < x + w - 6; wx += 10) if (r() > 0.55) b += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="5" height="7" fill="#ffd27a" opacity=".85"/>`;
        x += w + 2;
      }
      return sky(k, '#1a1640', '#5a3a7a') + stars(30, 11) + b + '<rect y="400" width="300" height="60" fill="#1f1a3a"/>';
    },
  },
  {
    id: 'con',
    name: 'Convention hall',
    draw: () =>
      '<rect width="300" height="460" fill="#efe3d0"/><rect y="0" width="300" height="70" fill="#d9c7ad"/>' +
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<path d="M${i * 32} 70l16 24 16-24z" fill="${['#e5483d', '#f2c12e', '#3aa356', '#3d6fe0', '#7a55c7'][i % 5]}"/>`).join('') +
      '<path d="M0 70Q150 84 300 70" stroke="#8a7a66" stroke-width="2" fill="none"/>' +
      '<rect x="20" y="120" width="70" height="110" rx="6" fill="#ffffff" stroke="#b9a98a" stroke-width="3"/><text x="55" y="168" text-anchor="middle" font-size="15" font-weight="700" font-family="Fredoka, system-ui, sans-serif" fill="#7a55c7">FURRY</text><text x="55" y="188" text-anchor="middle" font-size="15" font-weight="700" font-family="Fredoka, system-ui, sans-serif" fill="#e5483d">CON</text>' +
      '<path d="M0 360H300V460H0Z" fill="#a8354a"/><path d="M0 360H300" stroke="#7a2234" stroke-width="3"/>' +
      [20, 70, 120, 170, 220, 270].map(x => `<path d="M${x} 380l8 8M${x + 8} 380l-8 8" stroke="#c84a5e" stroke-width="2"/>`).join(''),
  },
  {
    id: 'bedroom',
    name: 'Bedroom',
    draw: () =>
      '<rect width="300" height="460" fill="#c8b6ff"/><rect y="330" width="300" height="130" fill="#7a5a9a"/>' +
      '<rect x="190" y="60" width="80" height="90" fill="#9fd8f2" stroke="#ffffff" stroke-width="6"/><path d="M230 60v90M190 105h80" stroke="#ffffff" stroke-width="4"/>' +
      '<rect x="24" y="70" width="52" height="70" fill="#ff8fc8" transform="rotate(-5 50 105)"/><path d="M50 84l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#fff36a" transform="rotate(-5 50 105)"/>' +
      '<rect x="96" y="90" width="46" height="58" fill="#7cf2d6" transform="rotate(4 119 119)"/><circle cx="119" cy="114" r="12" fill="#3a2a5a" transform="rotate(4 119 119)"/>' +
      '<rect x="20" y="270" width="34" height="62" rx="12" fill="#ff5fa8"/><ellipse cx="37" cy="290" rx="8" ry="10" fill="#ffd27a" opacity=".9"/><rect x="24" y="326" width="26" height="8" fill="#3a2a5a"/>',
  },
  {
    id: 'beach',
    name: 'Beach',
    draw: k =>
      sky(k, '#6fc8f2', '#d8f2ff') +
      '<circle cx="244" cy="70" r="26" fill="#ffe27a"/><path d="M0 290H300V350H0Z" fill="#2aa3c9"/><path d="M0 300q20-6 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0" stroke="#ffffff" stroke-width="3" fill="none" opacity=".6"/><path d="M0 340Q150 326 300 340V460H0Z" fill="#f2d79a"/>',
  },
  {
    id: 'forest',
    name: 'Forest',
    draw: k =>
      sky(k, '#bfe6c8', '#eaf7ea') +
      [
        [30, 1],
        [90, 0.8],
        [220, 1.1],
        [272, 0.85],
        [160, 0.7],
      ]
        .map(([x, s]) => `<g transform="translate(${x} ${330}) scale(${s})"><rect x="-8" y="-20" width="16" height="60" fill="#7a5236"/><path d="M0-200L54-40H-54Z" fill="#3f8a4a"/><path d="M0-240L44-110H-44Z" fill="#4fa35a"/></g>`)
        .join('') +
      '<path d="M0 350Q150 330 300 350V460H0Z" fill="#5a9a4a"/>',
  },
  {
    id: 'workshop',
    name: 'Workshop',
    draw: k =>
      '<rect width="300" height="460" fill="#e9dfcf"/>' +
      `<defs><pattern id="${k}p" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1.6" fill="#b9a98a"/></pattern></defs><rect x="20" y="40" width="260" height="170" fill="#d9c7ad"/><rect x="20" y="40" width="260" height="170" fill="url(#${k}p)"/>` +
      '<path d="M50 70v40M44 70h12M90 66l10 40M130 70a10 10 0 1 0 .1 0M230 66h24v50h-24z" stroke="#5a4a3a" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<rect x="190" y="220" width="80" height="80" rx="6" fill="#3a3540"/><rect x="200" y="232" width="60" height="44" fill="#26222b"/><rect x="216" y="262" width="28" height="12" fill="#f08a24"/><rect x="200" y="282" width="34" height="8" fill="#7ad3ff"/>' +
      '<rect y="300" width="300" height="16" fill="#9a6a3a"/><rect y="316" width="300" height="144" fill="#c9b48a"/>',
  },
  {
    id: 'clear',
    name: 'See-through',
    draw: () => '',
  },
];

export const sceneById = (id: string) => SCENES.find(s => s.id === id) || SCENES[0];
