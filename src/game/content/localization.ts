import type { Language } from '@/core/settings';

interface LocalizedText {
  name?: string;
  title?: string;
  description?: string;
}

type ContentEntry = Partial<Record<'en' | 'tr', LocalizedText>>;

/**
 * Names and descriptions for gameplay content. IDs match the definitions in
 * `src/game/content/*` plus prefixes (`weapon:`, `passive:`, `task:`, ...).
 * Russian remains the source language and is never duplicated here.
 */
const CONTENT: Record<string, ContentEntry> = {
  'weapon:pistol': {
    en: {
      name: 'Pistol',
      description: 'Automatically hits the nearest zombie. Reliable and needs no ammo.',
    },
    tr: {
      name: 'Tabanca',
      description: 'En yakın zombiye otomatik vurur. Güvenilir ve mermi gerektirmez.',
    },
  },
  'weapon:shotgun': {
    en: {
      name: 'Shotgun',
      description: 'Fires a spread in the movement direction. Great against tight crowds.',
    },
    tr: {
      name: 'Pompalı Tüfek',
      description: 'Hareket yönüne saçma saçar. Sık kalabalıklara karşı etkilidir.',
    },
  },
  'weapon:rifle': {
    en: {
      name: 'Rifle',
      description: 'Fast piercing shots at long range.',
    },
    tr: {
      name: 'Tüfek',
      description: 'Uzun menzilde hızlı delici atışlar.',
    },
  },
  'weapon:smg': {
    en: {
      name: 'SMG «Osa»',
      description: 'High rate of fire. Bullets spray in a random cone.',
    },
    tr: {
      name: '«Osa» Hafif Makineli',
      description: 'Yüksek atış hızı. Mermiler rastgele bir koni içinde dağılır.',
    },
  },
  'weapon:laser': {
    en: {
      name: 'Laser',
      description: 'A long beam to the target that lasts several seconds.',
    },
    tr: {
      name: 'Lazer',
      description: 'Hedefe birkaç saniye kalan uzun bir ışın.',
    },
  },
  'weapon:grenade': {
    en: {
      name: 'Grenade Launcher',
      description: 'Explosive shell in a random direction. Area damage.',
    },
    tr: {
      name: 'Bombaatar',
      description: 'Rastgele yöne patlayıcı mermi. Alan hasarı.',
    },
  },
  'weapon:rocket': {
    en: {
      name: 'Rocket Launcher',
      description: 'Heavy shell in the movement direction with a large explosion.',
    },
    tr: {
      name: 'Roketatar',
      description: 'Hareket yönüne büyük patlamalı ağır mermi.',
    },
  },
  'weapon:crossbow': {
    en: {
      name: 'Crossbow',
      description: 'A heavy piercing bolt at the nearest target. Slow but powerful.',
    },
    tr: {
      name: 'Arbalet',
      description: 'En yakın hedefe ağır, delici bir cıvata. Yavaş ama güçlü.',
    },
  },
  'weapon:hammer': {
    en: {
      name: 'Hammer',
      description: 'A short explosive strike at the nearest enemy.',
    },
    tr: {
      name: 'Çekiç',
      description: 'En yakın düşmana kısa menzilli patlayıcı darbe.',
    },
  },
  'weapon:flamer': {
    en: {
      name: 'Flamethrower',
      description: 'Sequential ring of fireballs: 8 shots over 8 seconds, faster with levels.',
    },
    tr: {
      name: 'Alev Makinesi',
      description: 'Sıralı ateş halkası: 8 saniyede 8 atış, seviyeyle hızlanır.',
    },
  },

  'weapon:shkval': {
    en: {
      name: 'Squall',
      description: 'Twin «Osa» barrels at maximum rate. Bullets pierce the first target.',
    },
    tr: {
      name: 'Bora',
      description: 'Maksimum hızda ikiz «Osa» namlusu. Mermiler ilk hedefi deler.',
    },
  },
  'weapon:kartech': {
    en: {
      name: 'Grapeshot',
      description: 'A wide heavy buckshot volley that pierces the first target.',
    },
    tr: {
      name: 'Saçma',
      description: 'İlk hedefi delen geniş ve ağır saçma salvosu.',
    },
  },
  'weapon:garpun': {
    en: {
      name: 'Harpoon',
      description: 'A heavy armor-piercing bolt that pierces up to eight targets.',
    },
    tr: {
      name: 'Zıpkın',
      description: 'Zırhı delen ve sekiz hedefe kadar geçen ağır cıvata.',
    },
  },
  'weapon:cluster': {
    en: {
      name: 'Cluster',
      description: 'Two heavy shells with large explosions.',
    },
    tr: {
      name: 'Küme',
      description: 'Büyük patlamalı iki ağır mermi.',
    },
  },
  'weapon:needle': {
    en: {
      name: 'Needle',
      description: 'A wide armor-piercing beam.',
    },
    tr: {
      name: 'İğne',
      description: 'Zırhı delen geniş bir ışın.',
    },
  },
  'weapon:marksman': {
    en: {
      name: 'Marksman',
      description: 'Two fast piercing shots at long range.',
    },
    tr: {
      name: 'Nişancı',
      description: 'Uzun menzilde iki hızlı delici atış.',
    },
  },
  'weapon:molotoboy': {
    en: {
      name: 'Maul',
      description: 'A heavy strike with a wide shockwave.',
    },
    tr: {
      name: 'Balyoz',
      description: 'Geniş şok dalgalı ağır bir darbe.',
    },
  },
  'weapon:peklo': {
    en: {
      name: 'Inferno',
      description: 'A dense ring of fire.',
    },
    tr: {
      name: 'Cehennem',
      description: 'Yoğun bir ateş halkası.',
    },
  },
  'weapon:kometa': {
    en: {
      name: 'Comet',
      description: 'A fast shell with a huge explosion.',
    },
    tr: {
      name: 'Komet',
      description: 'Büyük patlamalı hızlı bir mermi.',
    },
  },
  'weapon:duelist': {
    en: {
      name: 'Duelist',
      description: 'Two pistols with piercing rounds.',
    },
    tr: {
      name: 'Düellocu',
      description: 'Delici mermili iki tabanca.',
    },
  },
  'weapon:bombardier': {
    en: {
      name: 'Bombardier',
      description: 'Two arcing shells with wide explosions.',
    },
    tr: {
      name: 'Bombardıman',
      description: 'Geniş patlamalı iki havan mermisi.',
    },
  },
  'evolution:shkval': {
    en: {
      name: 'Squall',
      description:
        'Evolution of SMG «Osa» + Fire Rate 5. Twin barrels at maximum rate; bullets pierce the first target.',
    },
    tr: {
      name: 'Bora',
      description:
        '«Osa» HM + Atış Hızı 5 evrimi. Maksimum hızda ikiz namlu; mermiler ilk hedefi deler.',
    },
  },
  'evolution:kartech': {
    en: {
      name: 'Grapeshot',
      description:
        'Evolution of Shotgun + Might 5. A wide heavy buckshot volley that pierces the first target.',
    },
    tr: {
      name: 'Saçma',
      description:
        'Pompalı Tüfek + Güç 5 evrimi. İlk hedefi delen geniş ve ağır saçma salvosu.',
    },
  },
  'evolution:garpun': {
    en: {
      name: 'Harpoon',
      description:
        'Evolution of Crossbow + Armor 5. A heavy bolt that ignores armor and pierces up to eight targets.',
    },
    tr: {
      name: 'Zıpkın',
      description:
        'Arbalet + Zırh 5 evrimi. Zırhı yok sayan ve sekiz hedefe kadar delen ağır cıvata.',
    },
  },
  'evolution:cluster': {
    en: {
      name: 'Cluster',
      description:
        'Evolution of Grenade Launcher + Multishot 2. Two heavy shells with large explosions.',
    },
    tr: {
      name: 'Küme',
      description:
        'Bombaatar + Çoklu Atış 2 evrimi. Büyük patlamalı iki ağır mermi.',
    },
  },
  'evolution:needle': {
    en: {
      name: 'Needle',
      description:
        'Evolution of Laser + Magnet 5. A wide armor-piercing beam.',
    },
    tr: {
      name: 'İğne',
      description:
        'Lazer + Mıknatıs 5 evrimi. Zırhı delen geniş bir ışın.',
    },
  },
  'evolution:marksman': {
    en: {
      name: 'Marksman',
      description:
        'Evolution of Rifle + Speed 5. Two fast piercing shots at long range.',
    },
    tr: {
      name: 'Nişancı',
      description:
        'Tüfek + Hız 5 evrimi. Uzun menzilde iki hızlı delici atış.',
    },
  },
  'evolution:molotoboy': {
    en: {
      name: 'Maul',
      description:
        'Evolution of Hammer + Vitality 5. A heavy strike with a wide shockwave.',
    },
    tr: {
      name: 'Balyoz',
      description:
        'Çekiç + Dayanıklılık 5 evrimi. Geniş şok dalgalı ağır bir darbe.',
    },
  },
  'evolution:peklo': {
    en: {
      name: 'Inferno',
      description:
        'Evolution of Flamethrower + Regeneration 5. A dense piercing ring of fire.',
    },
    tr: {
      name: 'Cehennem',
      description:
        'Alev Makinesi + Yenilenme 5 evrimi. Yoğun ve delici bir ateş halkası.',
    },
  },
  'evolution:kometa': {
    en: {
      name: 'Comet',
      description:
        'Evolution of Rocket Launcher + Growth 5. A fast shell with a huge explosion.',
    },
    tr: {
      name: 'Komet',
      description:
        'Roketatar + Gelişim 5 evrimi. Büyük patlamalı hızlı bir mermi.',
    },
  },
  'evolution:duelist': {
    en: {
      name: 'Duelist',
      description:
        'Evolution of Pistol + Backfire 5. Two pistols with piercing rounds.',
    },
    tr: {
      name: 'Düellocu',
      description:
        'Tabanca + Karşı Ateş 5 evrimi. Delici mermili iki tabanca.',
    },
  },
  'evolution:bombardier': {
    en: {
      name: 'Bombardier',
      description:
        'Evolution of Mortar + Growth 5. Two arcing shells with wide explosions.',
    },
    tr: {
      name: 'Bombardıman',
      description:
        'Havan + Gelişim 5 evrimi. Geniş patlamalı iki havan mermisi.',
    },
  },

  'passive:might': {
    en: { name: 'Might', description: '+10% damage for all weapons.' },
    tr: { name: 'Güç', description: 'Tüm silahlar için +%10 hasar.' },
  },
  'passive:haste': {
    en: { name: 'Fire Rate', description: '−8% weapon cooldown.' },
    tr: { name: 'Atış Hızı', description: '−%8 silah bekleme süresi.' },
  },
  'passive:vitality': {
    en: { name: 'Vitality', description: '+20 max HP and +10% healing effectiveness.' },
    tr: { name: 'Dayanıklılık', description: '+20 maks. can ve +%10 iyileştirme etkinliği.' },
  },
  'passive:magnet': {
    en: { name: 'Magnet', description: '+25% XP pickup radius.' },
    tr: { name: 'Mıknatıs', description: '+%25 deneyim toplama yarıçapı.' },
  },
  'passive:armor': {
    en: { name: 'Armor', description: '−1 contact damage taken.' },
    tr: { name: 'Zırh', description: 'Alınan temas hasarı −1.' },
  },
  'passive:growth': {
    en: { name: 'Growth', description: '+10% XP gained.' },
    tr: { name: 'Gelişim', description: '+%10 kazanılan deneyim.' },
  },
  'passive:regen': {
    en: { name: 'Regeneration', description: '+0.35 HP per second.' },
    tr: { name: 'Yenilenme', description: 'Saniyede +0.35 can.' },
  },
  'passive:area': {
    en: { name: 'Area', description: '+10% projectile size.' },
    tr: { name: 'Alan', description: '+%10 mermi boyutu.' },
  },
  'passive:speed': {
    en: { name: 'Speed', description: '+8% movement speed.' },
    tr: { name: 'Hız', description: '+%8 hareket hızı.' },
  },
  'passive:amount': {
    en: { name: 'Multishot', description: '+1 projectile for all weapons.' },
    tr: { name: 'Çoklu Atış', description: 'Tüm silahlar için +1 mermi.' },
  },
  'bonus:gold': {
    en: { name: 'Coins', description: '+25 gold for this run.' },
    tr: { name: 'Altın', description: 'Bu sefer için +25 altın.' },
  },

  'contract:night-shift': {
    en: {
      name: 'Night Shift',
      description: 'The dark closes in and zombies speed up. Risk for reward.',
    },
    tr: {
      name: 'Gece Vardiyası',
      description: 'Karanlık çöküyor, zombiler hızlanıyor. Riskin karşılığı ödül.',
    },
  },
  'contract:horde-duty': {
    en: {
      name: 'Horde Duty',
      description: 'Denser waves and angrier enemies. Survive and get paid.',
    },
    tr: {
      name: 'Sürü Nöbeti',
      description: 'Daha yoğun dalgalar ve daha öfkeli düşmanlar. Hayatta kal ve kazan.',
    },
  },
  'contract:iron-quarantine': {
    en: {
      name: 'Iron Quarantine',
      description: 'Armored enemies and toxic fog. For the stubborn only.',
    },
    tr: {
      name: 'Demir Karantina',
      description: 'Zırhlı düşmanlar ve zehirli sis. Sadece inatçılar için.',
    },
  },
  'contract:storm-run': {
    en: {
      name: 'Storm Run',
      description: 'Storm and elites. A fast run with a bigger payout.',
    },
    tr: {
      name: 'Fırtına Koşusu',
      description: 'Fırtına ve elitler. Daha büyük ödüllü hızlı bir koşu.',
    },
  },

  'task:purge': {
    en: { name: 'Street Sweep', description: 'Kill 2000 zombies.' },
    tr: { name: 'Sokak Temizliği', description: '2000 zombi öldür.' },
  },
  'task:swarm': {
    en: { name: 'Great Purge', description: 'Kill 5000 zombies.' },
    tr: { name: 'Büyük Temizlik', description: '5000 zombi öldür.' },
  },
  'task:survivor': {
    en: { name: 'Hold Position', description: 'Survive 180 seconds.' },
    tr: { name: 'Mevzide Kal', description: '180 saniye dayan.' },
  },
  'task:xp': {
    en: { name: 'Trophy Collector', description: 'Collect 6000 XP.' },
    tr: { name: 'Ganimet Toplayıcı', description: '6000 deneyim topla.' },
  },
  'task:xp-hard': {
    en: { name: 'XP Hunter', description: 'Collect 18000 XP.' },
    tr: { name: 'Deneyim Avcısı', description: '18000 deneyim topla.' },
  },
  'task:spitters': {
    en: { name: 'Spitter Hunt', description: 'Kill 500 spitters.' },
    tr: { name: 'Tükürükçü Avı', description: '500 tükürükçü öldür.' },
  },
  'task:bombers': {
    en: { name: 'Bomb Disposal', description: 'Kill 300 bombers.' },
    tr: { name: 'Bomba İmhası', description: '300 bombacı öldür.' },
  },
  'task:tanks': {
    en: { name: 'Armor Breaker', description: 'Kill 120 shieldbearers.' },
    tr: { name: 'Zırh Kırıcı', description: '120 kalkan taşıyıcısı öldür.' },
  },
  'task:boss': {
    en: { name: 'Boss Hunt', description: 'Kill a boss.' },
    tr: { name: 'Patron Avı', description: 'Bir patron öldür.' },
  },

  'taskReward:damage': {
    en: { name: 'Damage Calibration', description: 'Increases all weapon damage.' },
    tr: { name: 'Hasar Ayarı', description: 'Tüm silah hasarını artırır.' },
  },
  'taskReward:armor': {
    en: { name: 'Reinforced Plates', description: 'Adds armor.' },
    tr: { name: 'Güçlendirilmiş Plakalar', description: 'Zırh ekler.' },
  },
  'taskReward:speed': {
    en: { name: 'Light Boots', description: 'Increases movement speed.' },
    tr: { name: 'Hafif Botlar', description: 'Hareket hızını artırır.' },
  },
  'taskReward:cooldown': {
    en: { name: 'Quick Bolt', description: 'Reduces weapon cooldown.' },
    tr: { name: 'Hızlı Sürgü', description: 'Silah bekleme süresini azaltır.' },
  },
  'taskReward:regen': {
    en: { name: 'Field Medkit', description: 'Speeds up regeneration.' },
    tr: { name: 'Saha Çantası', description: 'Yenilenmeyi hızlandırır.' },
  },
  'taskReward:magnet': {
    en: { name: 'Strong Magnet', description: 'Increases XP pickup radius.' },
    tr: { name: 'Güçlü Mıknatıs', description: 'Deneyim toplama yarıçapını artırır.' },
  },
  'ability:thorns': {
    en: { name: 'Thorns', description: 'Aura: periodically damages nearby enemies.' },
    tr: { name: 'Dikenler', description: 'Aura: yakındaki düşmanlara periyodik hasar.' },
  },
  'ability:shockwave': {
    en: { name: 'Pulse', description: 'Periodically emits a shockwave around you.' },
    tr: { name: 'Darbe', description: 'Çevrende periyodik şok dalgası yayar.' },
  },
  'ability:revive': {
    en: { name: 'Second Wind', description: 'Once automatically revives at 50% HP.' },
    tr: { name: 'İkinci Nefes', description: 'Bir kez %50 canla otomatik dirilir.' },
  },

  'meta:damage': {
    en: { name: 'Arsenal', description: '+6% weapon damage per level.' },
    tr: { name: 'Cephanelik', description: 'Seviye başına +%6 silah hasarı.' },
  },
  'meta:vitality': {
    en: { name: 'Body Armor', description: '+12 max HP and a full heal per level.' },
    tr: { name: 'Vücut Zırhı', description: 'Seviye başına +12 maks. can ve tam iyileşme.' },
  },
  'meta:speed': {
    en: { name: 'Sneakers', description: '+3% movement speed per level.' },
    tr: { name: 'Spor Ayakkabı', description: 'Seviye başına +%3 hareket hızı.' },
  },
  'meta:cooldown': {
    en: { name: 'Mechanic', description: '−3% weapon cooldown per level.' },
    tr: { name: 'Tamirci', description: 'Seviye başına −%3 silah bekleme süresi.' },
  },
  'meta:magnet': {
    en: { name: 'Magnet Module', description: '+10% XP pickup radius per level.' },
    tr: { name: 'Mıknatıs Modülü', description: 'Seviye başına +%10 deneyim toplama yarıçapı.' },
  },
  'meta:growth': {
    en: { name: 'Knowledge', description: '+6% XP gained per level.' },
    tr: { name: 'Bilgi', description: 'Seviye başına +%6 kazanılan deneyim.' },
  },
  'meta:armor': {
    en: { name: 'Armor', description: '−1 contact damage per level.' },
    tr: { name: 'Zırh', description: 'Seviye başına −1 temas hasarı.' },
  },
  'meta:regen': {
    en: { name: 'Medkit', description: '+0.2 HP per second per level.' },
    tr: { name: 'İlk Yardım', description: 'Seviye başına saniyede +0.2 can.' },
  },

  'weapon:mortar': {
    en: {
      name: 'Mortar',
      description: 'Lobs an explosive shell at a random nearby point. Slow, but a large blast.',
    },
    tr: {
      name: 'Havan',
      description: 'Yakındaki rastgele bir noktaya patlayıcı mermi atar. Yavaş ama geniş alan.',
    },
  },

  'boss:butcher': {
    en: { name: 'Butcher', title: 'Blood Rush' },
    tr: { name: 'Kasap', title: 'Kan Hücumu' },
  },
  'boss:pyromancer': {
    en: { name: 'Pyromancer', title: 'Ashen Volley' },
    tr: { name: 'Ateşçi', title: 'Kül Yaylımı' },
  },
  'boss:druid': {
    en: { name: 'Druid', title: 'Gripping Roots' },
    tr: { name: 'Druid', title: 'Sarmaşık Kökleri' },
  },
  'boss:colossus': {
    en: { name: 'Colossus', title: 'Earthshaker' },
    tr: { name: 'Kolos', title: 'Yer Sarsıcı' },
  },
  'boss:reaper': {
    en: { name: 'Reaper', title: 'Final Strike' },
    tr: { name: 'Azrail', title: 'Son Darbe' },
  },
  'boss:admiral': {
    en: { name: 'Admiral', title: 'Ninth Wave' },
    tr: { name: 'Amiral', title: 'Dokuzuncu Dalga' },
  },
  'boss:champion': {
    en: { name: 'Champion', title: 'Last Stand' },
    tr: { name: 'Şampiyon', title: 'Son Direniş' },
  },

  'enemy:walker': { en: { name: 'Walker' }, tr: { name: 'Yürüyen' } },
  'enemy:crawler': { en: { name: 'Crawler' }, tr: { name: 'Sürünen' } },
  'enemy:runner': { en: { name: 'Runner' }, tr: { name: 'Koşucu' } },
  'enemy:spitter': { en: { name: 'Spitter' }, tr: { name: 'Tükürükçü' } },
  'enemy:bloater': { en: { name: 'Bloater' }, tr: { name: 'Şişkin' } },
  'enemy:bomber': { en: { name: 'Bomber' }, tr: { name: 'Bombacı' } },
  'enemy:brute': { en: { name: 'Brute' }, tr: { name: 'Dev' } },
  'enemy:tank': { en: { name: 'Shieldbearer' }, tr: { name: 'Kalkanlı' } },
  'enemy:screamer': { en: { name: 'Screamer' }, tr: { name: 'Çığlıkçı' } },
  'enemy:burrower': { en: { name: 'Burrower' }, tr: { name: 'Kazıcı' } },
  'enemy:overseer': { en: { name: 'Overseer' }, tr: { name: 'Gözetmen' } },
  'enemy:tunnel_horror': {
    en: { name: 'Tunnel Horror' },
    tr: { name: 'Tünel Dehşeti' },
  },
  'enemy:gravedigger': {
    en: { name: 'Gravedigger' },
    tr: { name: 'Mezar Kazıcı' },
  },
  'enemy:infected': { en: { name: 'Infected' }, tr: { name: 'Enfekte' } },
  'enemy:looter': { en: { name: 'Looter' }, tr: { name: 'Yağmacı' } },
  'enemy:drowned': { en: { name: 'Drowned' }, tr: { name: 'Boğulmuş' } },
  'enemy:sapper': { en: { name: 'Sapper' }, tr: { name: 'Mayıncı' } },
  'enemy:boatswain': {
    en: { name: 'Boatswain' },
    tr: { name: 'Reis' },
  },

  'class:engineer': {
    en: {
      name: 'Engineer',
      description:
        'Places two temporary walls. First click sets the start, second sets the direction. Walls block actors but not shots.',
    },
    tr: {
      name: 'Mühendis',
      description:
        'İki geçici duvar kurar. İlk tıklama başlangıcı, ikincisi yönü belirler. Duvarlar aktörleri engeller, atışları engellemez.',
    },
  },
  'class:operative': {
    en: {
      name: 'Operative',
      description:
        'Throws a powerful grenade at the clicked point. Three charges; refills after all are used.',
    },
    tr: {
      name: 'Operatör',
      description:
        'Tıklanan noktaya güçlü el bombası atar. Üç şarj; hepsi bitince yenilenir.',
    },
  },
  'class:spy': {
    en: {
      name: 'Spy',
      description:
        'Instantly teleports to the clicked point within 600 range, even through walls.',
    },
    tr: {
      name: 'Casus',
      description:
        '600 menzil içindeki tıklanan noktaya anında ışınlanır, duvarlardan bile geçer.',
    },
  },
  'class:puppeteer': {
    en: {
      name: 'Puppeteer',
      description:
        'Places a decoy that distracts normal zombies for up to 15 seconds or until destroyed.',
    },
    tr: {
      name: 'Kuklacı',
      description:
        'Normal zombileri en fazla 15 saniye veya yok edilene kadar oyalayan bir yem yerleştirir.',
    },
  },
  'class:assault': {
    en: {
      name: 'Assault',
      description:
        'Deploys two turrets. A turret copies one of your weapons, except movement-aimed ones.',
    },
    tr: {
      name: 'Hücum',
      description:
        'İki taret kurar. Taret, hareket yönlü olanlar hariç silahlarından birini kopyalar.',
    },
  },
  'class:medic': {
    en: {
      name: 'Medic',
      description: 'Places a healing zone that restores the player\'s HP.',
    },
    tr: {
      name: 'Doktor',
      description: 'Oyuncunun canını yenileyen bir iyileştirme alanı kurar.',
    },
  },
  'class:chemist': {
    en: {
      name: 'Chemist',
      description: 'Spills acid that damages and slows zombies in the area.',
    },
    tr: {
      name: 'Kimyager',
      description: 'Alandaki zombilere hasar veren ve yavaşlatan asit döker.',
    },
  },
  'class:hunter': {
    en: {
      name: 'Hunter',
      description: 'Places a net that almost stops zombies.',
    },
    tr: {
      name: 'Avcı',
      description: 'Zombileri neredeyse durduran bir ağ kurar.',
    },
  },
  'class:sniper': {
    en: {
      name: 'Sniper',
      description: 'Fires a powerful piercing shot along a line to the clicked point.',
    },
    tr: {
      name: 'Keskin Nişancı',
      description: 'Tıklanan noktaya doğru güçlü, delici bir atış yapar.',
    },
  },
  'class:psionic': {
    en: {
      name: 'Psionic',
      description: 'Creates a wave at the clicked point: damage and knockback.',
    },
    tr: {
      name: 'Psiyonik',
      description: 'Tıklanan noktada dalga oluşturur: hasar ve geri itme.',
    },
  },
};

export function getContentText(
  language: Language,
  id: string,
  fallbackName: string,
  fallbackDescription = '',
): { name: string; title: string; description: string } {
  if (language === 'ru') {
    return {
      name: fallbackName,
      title: '',
      description: fallbackDescription,
    };
  }

  const entry = CONTENT[id]?.[language];
  return {
    name: entry?.name ?? fallbackName,
    title: entry?.title ?? '',
    description: entry?.description ?? fallbackDescription,
  };
}
