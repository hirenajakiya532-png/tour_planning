import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase, closeDatabase, withTransaction } from './client.js';
import { runMigrations } from './migrate.js';
import { hashPassword } from '../utils/crypto.js';
import { creditWalletTx, ensureWallet } from '../services/wallet.service.js';
import { createEntryPassTx, createStayPassTx } from '../services/pass.service.js';
import { logAudit } from '../services/audit.service.js';

const __filename = fileURLToPath(import.meta.url);

// Deterministic UUID helper so re-running seed is cleanly idempotent
function detId(key: string): string {
  const hash = crypto.createHash('sha256').update(`tourify:${key}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function seedDatabase(): Promise<void> {
  await initDatabase();
  await runMigrations();

  // 1. Roles & Permissions
  const roles = [
    { name: 'CUSTOMER', desc: 'Standard traveler with booking, planning, pass, and wallet access' },
    { name: 'HOTEL_ADMIN', desc: 'Manages hotels, rooms, availability, and guest check-in/out' },
    { name: 'RESTAURANT_ADMIN', desc: 'Manages restaurants, menus, and table reservations' },
    { name: 'TOUR_OPERATOR', desc: 'Manages tour packages and verifies tour/entry passes' },
    { name: 'SUPER_ADMIN', desc: 'Full platform governance, users, refunds, analytics, and audit logs' },
  ];

  for (const r of roles) {
    await db.query(
      `INSERT INTO roles (id, name, description)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO NOTHING`,
      [detId(`role:${r.name}`), r.name, r.desc]
    );
  }

  const permissions = [
    'destinations:manage',
    'hotels:manage',
    'restaurants:manage',
    'tours:manage',
    'passes:verify',
    'checkin:manage',
    'bookings:manage',
    'wallet:view_all',
    'refunds:process',
    'users:manage',
    'audit:view',
    'analytics:view',
    'tickets:manage',
  ];

  for (const code of permissions) {
    await db.query(
      `INSERT INTO permissions (id, code, description)
       VALUES ($1, $2, $3)
       ON CONFLICT (code) DO NOTHING`,
      [detId(`perm:${code}`), code, `Allows ${code}`]
    );
  }

  const rolePermMap: Record<string, string[]> = {
    HOTEL_ADMIN: ['hotels:manage', 'passes:verify', 'checkin:manage', 'bookings:manage', 'analytics:view'],
    RESTAURANT_ADMIN: ['restaurants:manage', 'bookings:manage', 'analytics:view'],
    TOUR_OPERATOR: ['tours:manage', 'passes:verify', 'checkin:manage', 'bookings:manage', 'analytics:view'],
    SUPER_ADMIN: permissions,
  };

  for (const [roleName, codes] of Object.entries(rolePermMap)) {
    const roleId = detId(`role:${roleName}`);
    for (const code of codes) {
      await db.query(
        `INSERT INTO role_permissions (role_id, permission_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [roleId, detId(`perm:${code}`)]
      );
    }
  }

  // 2. Demo Users (clearly marked sample accounts)
  const existingUsers = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM users');
  if (Number(existingUsers.rows[0].cnt) === 0) {
    const accounts = [
      {
        key: 'admin',
        email: 'admin@tourify.demo',
        pass: 'TourifyAdmin#2026',
        name: 'Aarav Mehta (Super Admin)',
        phone: '+91 98765 00001',
        role: 'SUPER_ADMIN',
      },
      {
        key: 'hotel',
        email: 'hotel@tourify.demo',
        pass: 'TourifyHotel#2026',
        name: 'Meera Nair (Hotel Admin)',
        phone: '+91 98765 00002',
        role: 'HOTEL_ADMIN',
      },
      {
        key: 'restaurant',
        email: 'restaurant@tourify.demo',
        pass: 'TourifyFood#2026',
        name: 'Kabir Verma (Restaurant Admin)',
        phone: '+91 98765 00003',
        role: 'RESTAURANT_ADMIN',
      },
      {
        key: 'operator',
        email: 'operator@tourify.demo',
        pass: 'TourifyTour#2026',
        name: 'Riya Sharma (Tour Operator)',
        phone: '+91 98765 00004',
        role: 'TOUR_OPERATOR',
      },
      {
        key: 'traveler',
        email: 'traveler@tourify.demo',
        pass: 'TourifyUser#2026',
        name: 'Ananya Kapoor',
        phone: '+91 98765 11223',
        role: 'CUSTOMER',
      },
    ];

    for (const acc of accounts) {
      const uid = detId(`user:${acc.key}`);
      const hash = await hashPassword(acc.pass);
      await db.query(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role_id, is_active, email_verified, email_verified_at)
         VALUES ($1,$2,$3,$4,$5,$6,TRUE,TRUE,NOW())
         ON CONFLICT (email) DO NOTHING`,
        [uid, acc.email, hash, acc.name, acc.phone, detId(`role:${acc.role}`)]
      );
      await ensureWallet(uid);
    }

    // Fund demo traveler wallet with ₹50,000 via double-entry ledger
    const travelerId = detId('user:traveler');
    await withTransaction(async (tx) => {
      await creditWalletTx(tx, {
        userId: travelerId,
        amountPaise: 5_000_000,
        category: 'SEED_PROMO_CREDIT',
        description: 'Demo sandbox welcome wallet balance (₹50,000)',
        idempotencyKey: 'seed-traveler-welcome-v1',
      });
    });

    await logAudit({
      userId: detId('user:admin'),
      action: 'SYSTEM_SEED_COMPLETE',
      entityType: 'SYSTEM',
      status: 'SUCCESS',
      metadata: { message: 'Initial sample catalog and RBAC roles seeded.' },
    });
  }

  // 3. Destinations
  const destinations = [
    {
      slug: 'goa',
      name: 'Goa Coast & Beaches',
      city: 'Panaji',
      state: 'Goa',
      category: 'Beach',
      desc: 'Sun-drenched Arabian Sea coastline famed for golden beaches, Portuguese-era churches, vibrant seafood shacks, and water sports.',
      season: 'Nov – Feb',
      budget: 14500,
      rating: 4.8,
      reviews: 1248,
      lat: 15.4909,
      lng: 73.8278,
      img: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=1200&q=80',
      popular: true,
    },
    {
      slug: 'jaipur',
      name: 'Jaipur — The Pink City',
      city: 'Jaipur',
      state: 'Rajasthan',
      category: 'Heritage',
      desc: 'Royal palaces, hilltop forts, vibrant bazaars, and exquisite Rajasthani hospitality steeped in Rajput history.',
      season: 'Oct – Mar',
      budget: 11800,
      rating: 4.7,
      reviews: 982,
      lat: 26.9124,
      lng: 75.7873,
      img: 'https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=1200&q=80',
      popular: true,
    },
    {
      slug: 'manali',
      name: 'Manali & Solang Valley',
      city: 'Manali',
      state: 'Himachal Pradesh',
      category: 'Mountains',
      desc: 'Snow-capped Himalayan peaks, cedar forests, river rafting, paragliding, and cozy mountain cafés.',
      season: 'Mar – Jun, Dec – Feb',
      budget: 13200,
      rating: 4.8,
      reviews: 864,
      lat: 32.2432,
      lng: 77.1892,
      img: 'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=1200&q=80',
      popular: true,
    },
    {
      slug: 'kerala',
      name: 'Alleppey & Munnar Backwaters',
      city: 'Alappuzha',
      state: 'Kerala',
      category: 'Nature',
      desc: 'Emerald palm-lined lagoons, private houseboat cruises, misty tea plantations, and Ayurvedic wellness retreats.',
      season: 'Sep – Mar',
      budget: 16400,
      rating: 4.9,
      reviews: 1105,
      lat: 9.4981,
      lng: 76.3388,
      img: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1200&q=80',
      popular: true,
    },
    {
      slug: 'udaipur',
      name: 'Udaipur — City of Lakes',
      city: 'Udaipur',
      state: 'Rajasthan',
      category: 'Luxury',
      desc: 'Romantic lakefront palaces, shimmering sunset boat rides on Lake Pichola, and marble courtyard heritage stays.',
      season: 'Oct – Mar',
      budget: 18500,
      rating: 4.9,
      reviews: 742,
      lat: 24.5854,
      lng: 73.7125,
      img: 'https://images.unsplash.com/photo-1587295656906-b06dca8f2340?auto=format&fit=crop&w=1200&q=80',
      popular: true,
    },
    {
      slug: 'varanasi',
      name: 'Varanasi Sacred Ghats',
      city: 'Varanasi',
      state: 'Uttar Pradesh',
      category: 'Spiritual',
      desc: 'One of the world’s oldest living cities, illuminated by evening Ganga Aarti ceremonies, silk looms, and sunrise boats.',
      season: 'Oct – Mar',
      budget: 8900,
      rating: 4.6,
      reviews: 635,
      lat: 25.3176,
      lng: 82.9739,
      img: 'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=1200&q=80',
      popular: false,
    },
    {
      slug: 'ladakh',
      name: 'Leh Ladakh High Passes',
      city: 'Leh',
      state: 'Ladakh',
      category: 'Adventure',
      desc: 'Dramatic turquoise alpine lakes, ancient hilltop monasteries, Khardung La pass, and unforgettable starlit skies.',
      season: 'May – Sep',
      budget: 24500,
      rating: 4.9,
      reviews: 590,
      lat: 34.1526,
      lng: 77.5771,
      img: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1200&q=80',
      popular: true,
    },
    {
      slug: 'andaman',
      name: 'Havelock & Andaman Islands',
      city: 'Port Blair',
      state: 'Andaman & Nicobar',
      category: 'Beach',
      desc: 'Crystal-clear coral reefs, powdery white sand at Radhanagar Beach, scuba diving, and serene island sunsets.',
      season: 'Nov – Apr',
      budget: 26800,
      rating: 4.8,
      reviews: 478,
      lat: 11.9761,
      lng: 92.9876,
      img: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=80',
      popular: false,
    },
  ];

  for (const d of destinations) {
    await db.query(
      `INSERT INTO destinations
       (id, slug, name, city, state, country, category, description, best_season, avg_budget_inr, rating, review_count, latitude, longitude, image_url, is_popular, data_source)
       VALUES ($1,$2,$3,$4,$5,'India',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'SAMPLE_SEED')
       ON CONFLICT (slug) DO NOTHING`,
      [
        detId(`dest:${d.slug}`),
        d.slug,
        d.name,
        d.city,
        d.state,
        d.category,
        d.desc,
        d.season,
        d.budget,
        d.rating,
        d.reviews,
        d.lat,
        d.lng,
        d.img,
        d.popular,
      ]
    );
  }

  // 4. Attractions
  const attractions = [
    ['goa', 'Fort Aguada Lighthouse', 'Heritage', '17th-century Portuguese sea fort overlooking the Arabian Sea.', 25000, '09:30 – 18:00', 90, 15.4922, 73.7737, 'https://images.unsplash.com/photo-1587922546307-776227941871?auto=format&fit=crop&w=800&q=80'],
    ['goa', 'Dudhsagar Waterfalls Safari', 'Nature', 'Four-tiered milky waterfall inside Bhagwan Mahaveer Sanctuary.', 65000, '07:00 – 16:00', 180, 15.3144, 74.3143, 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?auto=format&fit=crop&w=800&q=80'],
    ['jaipur', 'Amber Fort & Sheesh Mahal', 'Heritage', 'Grand hilltop sandstone fortress featuring the Hall of Mirrors.', 55000, '08:00 – 17:30', 150, 26.9855, 75.8513, 'https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=800&q=80'],
    ['jaipur', 'Hawa Mahal Palace', 'Architecture', 'Iconic honeycomb facade with 953 carved jharokha windows.', 20000, '09:00 – 17:00', 60, 26.9239, 75.8267, 'https://images.unsplash.com/photo-1477587458883-47145ed94245?auto=format&fit=crop&w=800&q=80'],
    ['manali', 'Solang Valley Paragliding Zone', 'Adventure', 'Year-round alpine adventure park with cable car and skiing.', 120000, '09:00 – 17:00', 180, 32.3166, 77.1571, 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=800&q=80'],
    ['manali', 'Hadimba Devi Cedar Temple', 'Spiritual', 'Pagoda-style wooden temple nestled inside towering deodars.', 10000, '08:00 – 18:00', 60, 32.2484, 77.1809, 'https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=800&q=80'],
    ['kerala', 'Vembanad Lake Houseboat Cruise', 'Nature', 'Scenic lagoon cruise through rice paddies and coconut groves.', 180000, '10:00 – 17:30', 240, 9.5916, 76.4044, 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=800&q=80'],
    ['udaipur', 'City Palace & Crystal Gallery', 'Heritage', 'Sprawling marble palace complex on the banks of Lake Pichola.', 45000, '09:30 – 17:30', 150, 24.5764, 73.6835, 'https://images.unsplash.com/photo-1587295656906-b06dca8f2340?auto=format&fit=crop&w=800&q=80'],
    ['varanasi', 'Dashashwamedh Evening Aarti', 'Spiritual', 'Mesmerizing riverfront lamp ritual performed at dusk.', 0, '18:00 – 20:00', 90, 25.3068, 83.0104, 'https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=800&q=80'],
    ['ladakh', 'Pangong Tso Lake Viewpoint', 'Nature', 'Color-changing high-altitude salt lake at 4,350 meters.', 40000, '06:00 – 19:00', 180, 33.7595, 78.6674, 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80'],
    ['andaman', 'Radhanagar Beach Coral Bay', 'Beach', 'Award-winning turquoise shoreline famed for reef snorkeling.', 30000, '06:00 – 18:00', 180, 11.9844, 92.9508, 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80'],
  ] as const;

  for (const [slug, name, cat, desc, fee, hrs, dur, lat, lng, img] of attractions) {
    await db.query(
      `INSERT INTO attractions
       (id, destination_id, name, category, description, entry_fee_paise, open_hours, duration_minutes, latitude, longitude, image_url, rating)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,4.7)
       ON CONFLICT (id) DO NOTHING`,
      [detId(`attr:${slug}:${name}`), detId(`dest:${slug}`), name, cat, desc, fee, hrs, dur, lat, lng, img]
    );
  }

  // 5. Hotels & Rooms
  const hotels = [
    {
      dest: 'goa',
      slug: 'azure-bay-resort-goa',
      name: 'Azure Bay Cliff Resort',
      city: 'Panaji',
      addr: 'Dona Paula Cliff Road, Panaji, Goa',
      desc: 'Contemporary oceanfront resort featuring an infinity pool, private sunset deck, spa pavilion, and coastal dining.',
      stars: 5,
      rating: 4.8,
      reviews: 412,
      minPrice: 680000,
      amenities: ['Infinity Pool', 'Free Wi-Fi', 'Sea View', 'Breakfast Included', 'Spa', 'Airport Shuttle'],
      photos: [
        'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=80',
        'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
      ],
      lat: 15.4562,
      lng: 73.8058,
      rooms: [
        ['Deluxe Sea View King', 'Private balcony overlooking Arabian Sea with rain shower.', 680000, 2, 6, 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=800&q=80'],
        ['Sunset Pool Suite', 'Spacious living suite with plunge pool and lounge access.', 1150000, 4, 3, 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80'],
      ],
    },
    {
      dest: 'jaipur',
      slug: 'rajputana-courtyard-haveli',
      name: 'Rajputana Courtyard Haveli',
      city: 'Jaipur',
      addr: 'Civil Lines Heritage Lane, Jaipur, Rajasthan',
      desc: 'Restored sandstone haveli with carved arches, rooftop fort views, courtyard dining, and evening folk music.',
      stars: 5,
      rating: 4.9,
      reviews: 328,
      minPrice: 540000,
      amenities: ['Heritage Courtyard', 'Rooftop Pool', 'Free Wi-Fi', 'Fine Dining', 'Valet Parking'],
      photos: [
        'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1000&q=80',
      ],
      lat: 26.9065,
      lng: 75.7834,
      rooms: [
        ['Maharaja Heritage Room', 'Hand-painted frescoes, teak four-poster bed, marble bath.', 540000, 2, 5, 'https://images.unsplash.com/photo-1595576508898-0ad5c879a061?auto=format&fit=crop&w=800&q=80'],
        ['Royal Jharokha Suite', 'Two-room suite with carved window alcove and butler service.', 920000, 3, 2, 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=800&q=80'],
      ],
    },
    {
      dest: 'manali',
      slug: 'pinecrest-alpine-lodge',
      name: 'Pinecrest Alpine Lodge',
      city: 'Manali',
      addr: 'Old Manali Cedar Ridge, Himachal Pradesh',
      desc: 'Boutique timber-and-stone mountain lodge surrounded by snow peaks with heated floors and fireplace lounge.',
      stars: 4,
      rating: 4.7,
      reviews: 274,
      minPrice: 420000,
      amenities: ['Heated Rooms', 'Mountain View', 'Fireplace', 'Free Wi-Fi', 'Cafe', 'Trek Desk'],
      photos: [
        'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1000&q=80',
      ],
      lat: 32.2564,
      lng: 77.1822,
      rooms: [
        ['Cedar Valley Studio', 'Panoramic glass window facing Rohtang ridge.', 420000, 2, 7, 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80'],
        ['Family Attic Chalet', 'Duplex loft sleeping four with private wooden deck.', 710000, 4, 3, 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=800&q=80'],
      ],
    },
    {
      dest: 'kerala',
      slug: 'emerald-lagoon-retreat',
      name: 'Emerald Lagoon Retreat',
      city: 'Alappuzha',
      addr: 'Punnamada Finishing Point, Alappuzha, Kerala',
      desc: 'Serene backwater resort with private jetty access, Ayurvedic spa cottages, and traditional Malabar kitchen.',
      stars: 5,
      rating: 4.9,
      reviews: 356,
      minPrice: 760000,
      amenities: ['Lagoon View', 'Ayurveda Spa', 'Private Jetty', 'Pool', 'Free Wi-Fi', 'Breakfast'],
      photos: [
        'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=80',
      ],
      lat: 9.5065,
      lng: 76.3491,
      rooms: [
        ['Waterfront Villa', 'Deck directly above the tranquil backwaters.', 760000, 2, 4, 'https://images.unsplash.com/photo-1584132967334-10e028bd69f7?auto=format&fit=crop&w=800&q=80'],
        ['Luxury Houseboat Suite', 'Overnight floating villa with private chef and sun deck.', 1390000, 3, 2, 'https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?auto=format&fit=crop&w=800&q=80'],
      ],
    },
    {
      dest: 'udaipur',
      slug: 'pichola-grand-palace',
      name: 'Pichola Grand Lake Hotel',
      city: 'Udaipur',
      addr: 'Hanuman Ghat, Lake Pichola, Udaipur',
      desc: 'Lakefront boutique hotel with mirrored dining terrace, candlelit boat transfers, and panoramic palace views.',
      stars: 5,
      rating: 4.9,
      reviews: 289,
      minPrice: 890000,
      amenities: ['Lake View', 'Boat Transfer', 'Rooftop Dining', 'Spa', 'Free Wi-Fi'],
      photos: [
        'https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1000&q=80',
      ],
      lat: 24.5798,
      lng: 73.6805,
      rooms: [
        ['Lakeview Canopy Room', 'Classic Rajasthani canopy bed facing City Palace.', 890000, 2, 4, 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=800&q=80'],
      ],
    },
    {
      dest: 'ladakh',
      slug: 'skyline-monastery-camp',
      name: 'Skyline Monastery Suites',
      city: 'Leh',
      addr: 'Upper Changspa Road, Leh, Ladakh',
      desc: 'Solar-heated luxury mountain suites offering oxygen-assisted comfort and dramatic Himalayan vistas.',
      stars: 4,
      rating: 4.8,
      reviews: 192,
      minPrice: 640000,
      amenities: ['Oxygen Support', 'Solar Heating', 'Free Wi-Fi', 'Organic Cafe', 'Airport Pickup'],
      photos: [
        'https://images.unsplash.com/photo-1445019980597-93fa8acb246c?auto=format&fit=crop&w=1000&q=80',
      ],
      lat: 34.1642,
      lng: 77.5739,
      rooms: [
        ['Alpine Horizon Room', 'Triple-glazed glass wall overlooking Stok Kangri.', 640000, 2, 5, 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80'],
      ],
    },
  ];

  const hotelOwnerId = detId('user:hotel');
  for (const h of hotels) {
    const hid = detId(`hotel:${h.slug}`);
    await db.query(
      `INSERT INTO hotels
       (id, destination_id, owner_id, slug, name, city, address, description, star_rating, rating, review_count, min_price_paise, amenities, photos, latitude, longitude, data_source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15,$16,'SAMPLE_SEED')
       ON CONFLICT (slug) DO NOTHING`,
      [
        hid,
        detId(`dest:${h.dest}`),
        hotelOwnerId,
        h.slug,
        h.name,
        h.city,
        h.addr,
        h.desc,
        h.stars,
        h.rating,
        h.reviews,
        h.minPrice,
        JSON.stringify(h.amenities),
        JSON.stringify(h.photos),
        h.lat,
        h.lng,
      ]
    );

    for (const [roomType, rDesc, rPrice, maxG, inv, photo] of h.rooms) {
      await db.query(
        `INSERT INTO hotel_rooms (id, hotel_id, room_type, description, price_paise, max_guests, total_inventory, amenities, photo_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
         ON CONFLICT (id) DO NOTHING`,
        [
          detId(`room:${h.slug}:${roomType}`),
          hid,
          roomType,
          rDesc,
          rPrice,
          maxG,
          inv,
          JSON.stringify(['King Bed', 'Smart TV', 'Wi-Fi', 'Climate Control']),
          photo,
        ]
      );
    }
  }

  // 6. Restaurants & Menus
  const restOwnerId = detId('user:restaurant');
  const restaurants = [
    {
      dest: 'goa',
      slug: 'coastal-spice-shack',
      name: 'Coastal Spice Pavilion',
      city: 'Panaji',
      addr: 'Fontainhas Latin Quarter, Panaji',
      cuisine: 'Goan Seafood',
      range: '₹₹',
      cost: 1200,
      hours: '11:30 – 23:00',
      rating: 4.8,
      reviews: 512,
      img: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1000&q=80',
      lat: 15.4952,
      lng: 73.8318,
      menu: [
        ['Goan Prawn Curry & Steamed Rice', 'Main Course', 'Fresh coastal prawns simmered in roasted coconut & kokum.', 58000, false, 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80'],
        ['Crispy Calimari Recheado', 'Starter', 'Spiced vinegar-chili marinated rings tossed in curry leaves.', 42000, false, 'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=600&q=80'],
        ['Bebinca & Coconut Gelato', 'Dessert', 'Traditional layered Goan pudding served warm.', 29000, true, 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=600&q=80'],
      ],
    },
    {
      dest: 'jaipur',
      slug: 'saffron-terrace-jaipur',
      name: 'Saffron Fort Terrace',
      city: 'Jaipur',
      addr: 'MI Road Heritage Roof, Jaipur',
      cuisine: 'Rajasthani Royal',
      range: '₹₹₹',
      cost: 1800,
      hours: '12:00 – 23:30',
      rating: 4.9,
      reviews: 446,
      img: 'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1000&q=80',
      lat: 26.9165,
      lng: 75.8021,
      menu: [
        ['Royal Dal Baati Churma Platter', 'Thali', 'Ghee-dipped wheat balls, five-lentil dal, sweet jaggery churma.', 65000, true, 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80'],
        ['Smoked Ker Sangri', 'Main Course', 'Desert beans & berries cooked in slow Rajasthani spices.', 46000, true, 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80'],
        ['Kesar Badam Lassi', 'Beverage', 'Chilled saffron-almond earthen cup lassi.', 19000, true, 'https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=600&q=80'],
      ],
    },
    {
      dest: 'manali',
      slug: 'driftwood-himalayan-cafe',
      name: 'Driftwood Himalayan Bistro',
      city: 'Manali',
      addr: 'Club House Road, Old Manali',
      cuisine: 'Cafe & Himalayan',
      range: '₹₹',
      cost: 950,
      hours: '08:30 – 22:30',
      rating: 4.7,
      reviews: 368,
      img: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1000&q=80',
      lat: 32.2531,
      lng: 77.1862,
      menu: [
        ['River Trout Herb Grill', 'Main Course', 'Fresh Kullu trout seared with rosemary & garlic butter.', 62000, false, 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=600&q=80'],
        ['Steamed Siddu & Walnut Chutney', 'Starter', 'Traditional Himachali savory stuffed bread.', 28000, true, 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=600&q=80'],
      ],
    },
    {
      dest: 'kerala',
      slug: 'malabar-leaf-kitchen',
      name: 'Malabar Banana Leaf Kitchen',
      city: 'Alappuzha',
      addr: 'Canal Bank Street, Alappuzha',
      cuisine: 'Kerala Coastal',
      range: '₹₹',
      cost: 1100,
      hours: '11:00 – 22:00',
      rating: 4.8,
      reviews: 294,
      img: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1000&q=80',
      lat: 9.4932,
      lng: 76.3324,
      menu: [
        ['Karimeen Pollichathu', 'Signature', 'Pearl spot fish wrapped and roasted in spiced banana leaf.', 64000, false, 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=600&q=80'],
        ['Appam & Vegetable Stew', 'Main Course', 'Lacy fermented rice hoppers with mild coconut stew.', 38000, true, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80'],
      ],
    },
  ];

  for (const r of restaurants) {
    const rid = detId(`rest:${r.slug}`);
    await db.query(
      `INSERT INTO restaurants
       (id, destination_id, owner_id, slug, name, city, address, cuisine_type, price_range, avg_cost_for_two, open_hours, rating, review_count, image_url, latitude, longitude, data_source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'SAMPLE_SEED')
       ON CONFLICT (slug) DO NOTHING`,
      [
        rid,
        detId(`dest:${r.dest}`),
        restOwnerId,
        r.slug,
        r.name,
        r.city,
        r.addr,
        r.cuisine,
        r.range,
        r.cost,
        r.hours,
        r.rating,
        r.reviews,
        r.img,
        r.lat,
        r.lng,
      ]
    );
    for (const [itemName, cat, desc, price, isVeg, img] of r.menu) {
      await db.query(
        `INSERT INTO restaurant_menus (id, restaurant_id, item_name, category, description, price_paise, is_veg, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO NOTHING`,
        [detId(`menu:${r.slug}:${itemName}`), rid, itemName, cat, desc, price, isVeg, img]
      );
    }
  }

  // 7. Tour Packages
  const operatorId = detId('user:operator');
  const tours = [
    {
      dest: 'goa',
      slug: 'goa-coastal-escape-4d',
      title: 'Goa Sun, Spice & Heritage Escape',
      summary: '4 days exploring North & South Goa beaches, Fontainhas walk, Dudhsagar Jeep Safari, and Mandovi sunset cruise.',
      days: 4,
      price: 1299900,
      maxGroup: 16,
      highlights: ['Dudhsagar Jeep Safari', 'Mandovi River Cruise', 'Old Goa Heritage Walk', 'Beachside Breakfasts'],
      inclusions: ['AC Coach Transfers', 'Certified Tour Guide', 'Entry Pass Fees', '3 Breakfasts'],
      transport: 'AC Luxury Tempo Traveller + Ferry Cruise',
      img: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=1000&q=80',
      rating: 4.9,
      reviews: 318,
      trending: true,
    },
    {
      dest: 'jaipur',
      slug: 'royal-rajasthan-circuit-5d',
      title: 'Royal Jaipur & Amer Heritage Trail',
      summary: 'Guided fortress expedition covering Amer Fort, Nahargarh sunset, Johari Bazaar culinary walk, and block-printing studio.',
      days: 3,
      price: 949900,
      maxGroup: 14,
      highlights: ['Amer Fort Elephant Gate', 'Hawa Mahal Photo Walk', 'Folk Cultural Dinner', 'Block Print Workshop'],
      inclusions: ['Chauffeur Sedan/SUV', 'Monument Entry Passes', 'Local Historian Guide', 'Cultural Dinner'],
      transport: 'Private AC SUV + Guided Walks',
      img: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?auto=format&fit=crop&w=1000&q=80',
      rating: 4.8,
      reviews: 245,
      trending: true,
    },
    {
      dest: 'kerala',
      slug: 'kerala-backwaters-serenity-5d',
      title: 'Kerala Backwaters & Tea Hills Retreat',
      summary: 'Unwind across Alleppey houseboats, Munnar misty tea estates, spice gardens, and Kathakali evening theater.',
      days: 5,
      price: 1849900,
      maxGroup: 12,
      highlights: ['Private Houseboat Day Cruise', 'Munnar Tea Museum', 'Spice Plantation Tasting', 'Kathakali Show'],
      inclusions: ['All Road Transfers', 'Houseboat Lunch', 'Entry Tickets', 'English/Hindi Guide'],
      transport: 'AC Innova Crysta + Kettuvallam Houseboat',
      img: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1000&q=80',
      rating: 4.9,
      reviews: 286,
      trending: true,
    },
    {
      dest: 'ladakh',
      slug: 'ladakh-pangong-expedition-6d',
      title: 'Leh, Nubra & Pangong High-Pass Expedition',
      summary: 'High-altitude adventure crossing Khardung La, camel rides in Hunder dunes, and camping beside turquoise Pangong Lake.',
      days: 6,
      price: 2399900,
      maxGroup: 10,
      highlights: ['Khardung La 5,359m', 'Pangong Lake Sunrise', 'Diskit Monastery', 'Oxygen Kit Support'],
      inclusions: ['4x4 Expedition SUV', 'Inner Line Permits', 'Oxygen Backup', 'Breakfast & Dinner'],
      transport: '4x4 Himalayan Expedition SUV',
      img: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1000&q=80',
      rating: 4.9,
      reviews: 194,
      trending: true,
    },
  ];

  for (const t of tours) {
    await db.query(
      `INSERT INTO tour_packages
       (id, destination_id, operator_id, slug, title, summary, duration_days, price_paise, max_group_size, highlights, inclusions, transport_info, image_url, rating, review_count, is_trending)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16)
       ON CONFLICT (slug) DO NOTHING`,
      [
        detId(`tour:${t.slug}`),
        detId(`dest:${t.dest}`),
        operatorId,
        t.slug,
        t.title,
        t.summary,
        t.days,
        t.price,
        t.maxGroup,
        JSON.stringify(t.highlights),
        JSON.stringify(t.inclusions),
        t.transport,
        t.img,
        t.rating,
        t.reviews,
        t.trending,
      ]
    );
  }

  // 8. Sample Itinerary, Entry Pass, Hotel Booking + Stay Pass, Reviews & Notifications for demo traveler
  const travelerId = detId('user:traveler');
  const sampleItinId = detId('itin:sample-goa');
  const itinExists = await db.query('SELECT id FROM itineraries WHERE id = $1', [sampleItinId]);
  if (itinExists.rowCount === 0) {
    await db.query(
      `INSERT INTO itineraries (id, user_id, title, start_date, end_date, travelers, estimated_cost_inr, share_token, is_public, notes)
       VALUES ($1,$2,'Goa Long Weekend Escape','2027-01-15','2027-01-17',2,18500,'goa-weekend-demo-2027',TRUE,'Balanced mix of heritage forts, beaches, and seafood.')`,
      [sampleItinId, travelerId]
    );
    const items = [
      [1, 1, 'ATTRACTION', 'Fort Aguada Lighthouse', 'Sinquerim, Goa', 15.4922, 73.7737, 500, '10:00'],
      [1, 2, 'RESTAURANT', 'Coastal Spice Pavilion', 'Fontainhas, Panaji', 15.4952, 73.8318, 1200, '13:00'],
      [2, 1, 'ATTRACTION', 'Dudhsagar Waterfalls Safari', 'Mollem National Park', 15.3144, 74.3143, 1300, '08:00'],
      [3, 1, 'HOTEL', 'Checkout — Azure Bay Cliff Resort', 'Dona Paula, Panaji', 15.4562, 73.8058, 6800, '11:00'],
    ] as const;
    for (const [day, order, type, title, loc, lat, lng, cost, time] of items) {
      await db.query(
        `INSERT INTO itinerary_items (id, itinerary_id, day_number, sort_order, item_type, title, location_name, latitude, longitude, estimated_inr, scheduled_time)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [detId(`ititem:${day}:${order}`), sampleItinId, day, order, type, title, loc, lat, lng, cost, time]
      );
    }

    // Create sample digital entry pass
    await createEntryPassTx(db, {
      userId: travelerId,
      passType: 'ATTRACTION_ENTRY',
      holderName: 'Ananya Kapoor',
      title: 'Amber Fort & Sheesh Mahal Fast-Track',
      locationName: 'Jaipur, Rajasthan',
      validFrom: new Date(Date.now() - 86400_000).toISOString(),
      validUntil: new Date(Date.now() + 30 * 86400_000).toISOString(),
      pricePaise: 55000,
    });

    // Create sample hotel booking & stay pass
    const bookingId = detId('hb:sample-goa');
    await db.query(
      `INSERT INTO hotel_bookings
       (id, booking_code, user_id, hotel_id, room_id, check_in_date, check_out_date, guests, rooms_count, nights, subtotal_paise, tax_paise, total_paise, status, payment_status, payment_method)
       VALUES ($1,'HB-SAMPLE101',$2,$3,$4,'2027-01-15','2027-01-17',2,1,2,1360000,163200,1523200,'CONFIRMED','PAID','WALLET')
       ON CONFLICT (id) DO NOTHING`,
      [
        bookingId,
        travelerId,
        detId('hotel:azure-bay-resort-goa'),
        detId('room:azure-bay-resort-goa:Deluxe Sea View King'),
      ]
    );
    await createStayPassTx(db, {
      userId: travelerId,
      hotelBookingId: bookingId,
      holderName: 'Ananya Kapoor',
      hotelName: 'Azure Bay Cliff Resort',
      roomType: 'Deluxe Sea View King',
      checkInDate: '2027-01-15',
      checkOutDate: '2027-01-17',
    });

    // Sample reviews
    const reviews = [
      ['DESTINATION', detId('dest:goa'), 5, 'Effortless trip planning & QR passes!', 'Booked Azure Bay Resort and Dudhsagar safari together. Scanning the QR pass saved us 40 minutes at the gate.'],
      ['HOTEL', detId('hotel:rajputana-courtyard-haveli'), 5, 'Breathtaking heritage stay', 'Impeccable courtyard breakfast and seamless digital check-in. Will return every winter.'],
      ['TOUR', detId('tour:kerala-backwaters-serenity-5d'), 5, 'Best houseboat experience in Alleppey', 'Everything from transfers to dining was transparent with instant GST invoices in the wallet.'],
    ] as const;

    for (const [ttype, tid, rating, title, comment] of reviews) {
      await db.query(
        `INSERT INTO reviews (id, user_id, target_type, target_id, rating, title, comment)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [detId(`review:${title}`), travelerId, ttype, tid, rating, title, comment]
      );
    }

    await db.query(
      `INSERT INTO notifications (id, user_id, category, title, message, metadata)
       VALUES ($1,$2,'WALLET','Welcome to TOURIFY Sandbox','₹50,000 demo wallet credit added via double-entry ledger. Explore bookings, QR passes, and check-ins safely.','{}')
       ON CONFLICT (id) DO NOTHING`,
      [detId('notif:welcome'), travelerId]
    );
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  seedDatabase()
    .then(async () => {
      console.log('[DB] Seed complete.');
      await closeDatabase();
    })
    .catch(async (err) => {
      console.error('[DB] Seed failed:', err);
      await closeDatabase();
      process.exit(1);
    });
}
