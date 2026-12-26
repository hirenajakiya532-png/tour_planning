/**
 * Read-only preview catalog returned ONLY when a public catalog GET request
 * cannot reach the backend API (for example, on a standalone Vercel preview
 * before the Render backend URL is configured).
 *
 * When the live backend API responds normally, real database data is always used.
 * Mutations (bookings, payments, logins, OTP, wallet, reviews POST) are NEVER faked.
 */

const DEMO_DESTINATIONS = [
  {
    id: '11111111-1111-4111-a111-111111111101',
    slug: 'goa-coast',
    name: 'Goa Coast & Beaches',
    city: 'Panaji',
    state: 'Goa',
    country: 'India',
    category: 'Beach',
    description:
      'Sunlit golden coastlines, Portuguese heritage quarters in Fontainhas, water sports, and breezy sunset cafes across North and South Goa.',
    best_season: 'Nov – Feb',
    avg_budget_inr: 18500,
    rating: '4.8',
    review_count: 1248,
    latitude: 15.2993,
    longitude: 74.124,
    image_url: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=1000&q=80',
    is_popular: true,
  },
  {
    id: '11111111-1111-4111-a111-111111111102',
    slug: 'jaipur-pink-city',
    name: 'Jaipur — The Pink City',
    city: 'Jaipur',
    state: 'Rajasthan',
    country: 'India',
    category: 'Heritage',
    description:
      'Grand sandstone forts, mirror-work palaces, vibrant Johari bazaars, and royal Rajasthani hospitality framed by the Aravalli hills.',
    best_season: 'Oct – Mar',
    avg_budget_inr: 14500,
    rating: '4.9',
    review_count: 982,
    latitude: 26.9124,
    longitude: 75.7873,
    image_url: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?auto=format&fit=crop&w=1000&q=80',
    is_popular: true,
  },
  {
    id: '11111111-1111-4111-a111-111111111103',
    slug: 'manali-solang-valley',
    name: 'Manali & Solang Valley',
    city: 'Manali',
    state: 'Himachal Pradesh',
    country: 'India',
    category: 'Mountains',
    description:
      'Snow-dusted Himalayan peaks, pine forests, paragliding over Solang Valley, and cozy cedarwood cafes in Old Manali.',
    best_season: 'Mar – Jun, Dec – Feb',
    avg_budget_inr: 16000,
    rating: '4.7',
    review_count: 864,
    latitude: 32.2432,
    longitude: 77.1892,
    image_url: 'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=1000&q=80',
    is_popular: true,
  },
  {
    id: '11111111-1111-4111-a111-111111111104',
    slug: 'udaipur-lakes',
    name: 'Udaipur — City of Lakes',
    city: 'Udaipur',
    state: 'Rajasthan',
    country: 'India',
    category: 'Luxury',
    description:
      'Romantic marble palaces mirrored in Lake Pichola, private sunset boat rides, rooftop dining, and timeless Mewar architecture.',
    best_season: 'Sep – Mar',
    avg_budget_inr: 22000,
    rating: '4.9',
    review_count: 1105,
    latitude: 24.5854,
    longitude: 73.7125,
    image_url: 'https://images.unsplash.com/photo-1599661046289-e31897846e41?auto=format&fit=crop&w=1000&q=80',
    is_popular: true,
  },
  {
    id: '11111111-1111-4111-a111-111111111105',
    slug: 'alleppey-backwaters',
    name: 'Alleppey & Munnar Backwaters',
    city: 'Alappuzha',
    state: 'Kerala',
    country: 'India',
    category: 'Nature',
    description:
      'Glide through palm-lined lagoons on traditional houseboats, explore misty tea estates, and savor authentic Kerala coastal cuisine.',
    best_season: 'Sep – Mar',
    avg_budget_inr: 17500,
    rating: '4.8',
    review_count: 742,
    latitude: 9.4981,
    longitude: 76.3388,
    image_url: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1000&q=80',
    is_popular: true,
  },
  {
    id: '11111111-1111-4111-a111-111111111106',
    slug: 'leh-ladakh',
    name: 'Leh Ladakh High Passes',
    city: 'Leh',
    state: 'Ladakh',
    country: 'India',
    category: 'Adventure',
    description:
      'Turquoise Pangong Lake, cliffside monasteries, Khardung La mountain pass, and crystal-clear starlit nights at high altitude.',
    best_season: 'May – Sep',
    avg_budget_inr: 28000,
    rating: '4.9',
    review_count: 635,
    latitude: 34.1526,
    longitude: 77.5771,
    image_url: 'https://images.unsplash.com/photo-1581793745862-99fde7fa73d2?auto=format&fit=crop&w=1000&q=80',
    is_popular: true,
  },
];

const DEMO_ATTRACTIONS: Record<string, Array<Record<string, unknown>>> = {
  'goa-coast': [
    {
      id: 'aaaa1111-1111-4111-a111-111111111101',
      name: 'Aguada Fort & Lighthouse',
      category: 'Heritage',
      description: '17th-century Portuguese fort overlooking the Arabian Sea with sweeping sunset views.',
      open_hours: '09:30 AM – 06:00 PM',
      entry_fee_paise: 15000,
      latitude: 15.4926,
      longitude: 73.7736,
      image_url: 'https://images.unsplash.com/photo-1587922546307-776227941871?auto=format&fit=crop&w=800&q=80',
    },
    {
      id: 'aaaa1111-1111-4111-a111-111111111102',
      name: 'Dudhsagar Falls Jeep Pass',
      category: 'Nature',
      description: 'Four-tiered waterfall cascading through the Western Ghats inside Bhagwan Mahaveer Sanctuary.',
      open_hours: '07:00 AM – 04:00 PM',
      entry_fee_paise: 60000,
      latitude: 15.3144,
      longitude: 74.3143,
      image_url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=800&q=80',
    },
  ],
  'jaipur-pink-city': [
    {
      id: 'aaaa1111-1111-4111-a111-111111111103',
      name: 'Amber Fort & Sheesh Mahal',
      category: 'Heritage',
      description: 'Hilltop palace fortress featuring intricate mirror halls, courtyards, and Maota Lake views.',
      open_hours: '08:00 AM – 05:30 PM',
      entry_fee_paise: 20000,
      latitude: 26.9855,
      longitude: 75.8513,
      image_url: 'https://images.unsplash.com/photo-1524492412937-b28074a5d7da?auto=format&fit=crop&w=800&q=80',
    },
  ],
};

const DEMO_HOTELS = [
  {
    id: '22222222-2222-4222-a222-222222222201',
    destination_id: '11111111-1111-4111-a111-111111111101',
    destination_name: 'Goa Coast & Beaches',
    destination_slug: 'goa-coast',
    slug: 'azure-bay-beach-resort-goa',
    name: 'Azure Bay Beach Resort',
    city: 'Goa',
    address: 'Calangute Beach Road, North Goa, Goa 403516',
    description:
      'Oceanfront resort with infinity pool, private beach access, spa pavilion, and freshly caught Goan coastal dining.',
    star_rating: 5,
    rating: '4.9',
    review_count: 412,
    min_price_paise: 649900,
    amenities: ['Infinity Pool', 'Private Beach', 'Free Wi-Fi', 'Breakfast Included', 'Airport Transfer'],
    photos: [
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
    ],
    contact_phone: '9820012345',
    contact_email: 'reservations@azurebay.example',
    check_in_time: '14:00',
    check_out_time: '11:00',
  },
  {
    id: '22222222-2222-4222-a222-222222222202',
    destination_id: '11111111-1111-4111-a111-111111111102',
    destination_name: 'Jaipur — The Pink City',
    destination_slug: 'jaipur-pink-city',
    slug: 'saffron-courtyard-haveli-jaipur',
    name: 'Saffron Courtyard Haveli',
    city: 'Jaipur',
    address: 'Bani Park Heritage Lane, Jaipur, Rajasthan 302016',
    description:
      'Restored sandstone haveli blending royal Rajasthani arches, rooftop pool views of Nahargarh Fort, and modern comfort.',
    star_rating: 4,
    rating: '4.8',
    review_count: 328,
    min_price_paise: 429900,
    amenities: ['Rooftop Pool', 'Heritage Dining', 'Free Wi-Fi', 'Courtyard Garden'],
    photos: [
      'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1000&q=80',
    ],
    contact_phone: '9829012345',
    contact_email: 'stay@saffronhaveli.example',
    check_in_time: '13:00',
    check_out_time: '11:00',
  },
  {
    id: '22222222-2222-4222-a222-222222222203',
    destination_id: '11111111-1111-4111-a111-111111111103',
    destination_name: 'Manali & Solang Valley',
    destination_slug: 'manali-solang-valley',
    slug: 'pinecrest-mountain-lodge-manali',
    name: 'Pinecrest Mountain Lodge',
    city: 'Manali',
    address: 'Hadimba Temple Road, Old Manali, Himachal Pradesh 175131',
    description:
      'Timber-and-stone alpine retreat surrounded by deodar forests, featuring heated rooms and panoramic snow-peak balconies.',
    star_rating: 4,
    rating: '4.7',
    review_count: 274,
    min_price_paise: 389900,
    amenities: ['Mountain View', 'Heated Rooms', 'Bonfire Deck', 'Free Parking', 'Cafe'],
    photos: [
      'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1000&q=80',
      'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=80',
    ],
    contact_phone: '9816012345',
    contact_email: 'hello@pinecrestlodge.example',
    check_in_time: '14:00',
    check_out_time: '11:00',
  },
  {
    id: '22222222-2222-4222-a222-222222222204',
    destination_id: '11111111-1111-4111-a111-111111111104',
    destination_name: 'Udaipur — City of Lakes',
    destination_slug: 'udaipur-lakes',
    slug: 'pichola-grand-palace-udaipur',
    name: 'Pichola Grand Palace',
    city: 'Udaipur',
    address: 'Haridasji Ki Magri, Lake Pichola, Udaipur 313001',
    description:
      'Lakeside luxury hotel offering sunset terrace suites, heritage spa rituals, and private boat transfers.',
    star_rating: 5,
    rating: '4.9',
    review_count: 356,
    min_price_paise: 789900,
    amenities: ['Lake View', 'Spa & Wellness', 'Fine Dining', 'Boat Jetty', 'Free Wi-Fi'],
    photos: [
      'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1000&q=80',
    ],
    contact_phone: '9828012345',
    contact_email: 'concierge@picholagrand.example',
    check_in_time: '14:00',
    check_out_time: '12:00',
  },
  {
    id: '22222222-2222-4222-a222-222222222205',
    destination_id: '11111111-1111-4111-a111-111111111105',
    destination_name: 'Alleppey & Munnar Backwaters',
    destination_slug: 'alleppey-backwaters',
    slug: 'backwater-lagoon-retreat-alleppey',
    name: 'Backwater Lagoon Retreat',
    city: 'Alappuzha',
    address: 'Punnamada Finishing Point, Alleppey, Kerala 688013',
    description:
      'Serene waterfront villas with Ayurvedic wellness spa, traditional houseboat dock, and farm-to-table Kerala meals.',
    star_rating: 4,
    rating: '4.8',
    review_count: 289,
    min_price_paise: 469900,
    amenities: ['Waterfront', 'Ayurvedic Spa', 'Houseboat Dock', 'Free Breakfast', 'Wi-Fi'],
    photos: [
      'https://images.unsplash.com/photo-1584132967334-10e028bd69f7?auto=format&fit=crop&w=1000&q=80',
    ],
    contact_phone: '9847012345',
    contact_email: 'stay@backwaterretreat.example',
    check_in_time: '13:00',
    check_out_time: '11:00',
  },
  {
    id: '22222222-2222-4222-a222-222222222206',
    destination_id: '11111111-1111-4111-a111-111111111106',
    destination_name: 'Leh Ladakh High Passes',
    destination_slug: 'leh-ladakh',
    slug: 'ladakh-horizon-boutique-stay-leh',
    name: 'Ladakh Horizon Boutique Stay',
    city: 'Leh',
    address: 'Changspa Road, Leh, Ladakh 194101',
    description:
      'Cozy Himalayan stone hotel with solar-heated suites, oxygen support desk, apricot garden, and mountain-view terrace.',
    star_rating: 4,
    rating: '4.7',
    review_count: 192,
    min_price_paise: 519900,
    amenities: ['Mountain Terrace', 'Oxygen Support', 'Heated Rooms', 'Airport Pickup', 'Cafe'],
    photos: [
      'https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=1000&q=80',
    ],
    contact_phone: '9810012345',
    contact_email: 'desk@ladakhhorizon.example',
    check_in_time: '12:00',
    check_out_time: '10:00',
  },
];

const DEMO_HOTEL_ROOMS = (hotelId: string, basePaise: number) => [
  {
    id: `${hotelId.slice(0, 35)}1`,
    room_type: 'Deluxe King Room',
    description: 'Spacious king bed, private balcony, rain shower, smart TV, and complimentary breakfast.',
    price_paise: basePaise,
    max_guests: 2,
    total_inventory: 8,
    available_rooms: 6,
    photo_url: 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: `${hotelId.slice(0, 35)}2`,
    room_type: 'Signature Family Suite',
    description: 'Living lounge, dual queen beds, panoramic view terrace, and late check-out privilege.',
    price_paise: Math.round(basePaise * 1.45),
    max_guests: 4,
    total_inventory: 4,
    available_rooms: 3,
    photo_url: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80',
  },
];

const DEMO_HOTEL_MENU = [
  { id: 'fm-1', item_name: 'Masala Dosa & Sambar', category: 'Breakfast', price_paise: 24000, is_veg: true },
  { id: 'fm-2', item_name: 'Paneer Tikka Platter', category: 'Starters', price_paise: 36000, is_veg: true },
  { id: 'fm-3', item_name: 'Grilled Coastal Prawns', category: 'Main Course', price_paise: 54000, is_veg: false },
];

const DEMO_RESTAURANTS = [
  {
    id: '33333333-3333-4333-a333-333333333301',
    destination_id: '11111111-1111-4111-a111-111111111101',
    destination_name: 'Goa Coast & Beaches',
    slug: 'coastal-spice-shack-goa',
    name: 'Coastal Spice Shack',
    city: 'Panaji',
    address: 'Fontainhas Latin Quarter, Panaji, Goa',
    cuisine_type: 'Goan Seafood',
    price_range: '₹₹',
    avg_cost_for_two: 1200,
    open_hours: '11:30 AM – 11:00 PM',
    rating: '4.8',
    review_count: 512,
    image_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333302',
    destination_id: '11111111-1111-4111-a111-111111111102',
    destination_name: 'Jaipur — The Pink City',
    slug: 'royal-thali-veranda-jaipur',
    name: 'Royal Thali Veranda',
    city: 'Jaipur',
    address: 'MI Road Heritage Courtyard, Jaipur',
    cuisine_type: 'Rajasthani Royal',
    price_range: '₹₹',
    avg_cost_for_two: 1100,
    open_hours: '12:00 PM – 10:30 PM',
    rating: '4.9',
    review_count: 446,
    image_url: 'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333303',
    destination_id: '11111111-1111-4111-a111-111111111103',
    destination_name: 'Manali & Solang Valley',
    slug: 'cedar-roast-cafe-manali',
    name: 'Cedar Roast Cafe',
    city: 'Manali',
    address: 'Clubhouse Road, Old Manali',
    cuisine_type: 'Cafe & Himalayan',
    price_range: '₹',
    avg_cost_for_two: 750,
    open_hours: '08:30 AM – 10:00 PM',
    rating: '4.7',
    review_count: 368,
    image_url: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333304',
    destination_id: '11111111-1111-4111-a111-111111111105',
    destination_name: 'Alleppey & Munnar Backwaters',
    slug: 'malabar-lagoon-kitchen-alleppey',
    name: 'Malabar Lagoon Kitchen',
    city: 'Alappuzha',
    address: 'Punnamada Jetty Road, Alleppey',
    cuisine_type: 'Kerala Coastal',
    price_range: '₹₹',
    avg_cost_for_two: 950,
    open_hours: '11:00 AM – 10:00 PM',
    rating: '4.8',
    review_count: 294,
    image_url: 'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333305',
    destination_id: '11111111-1111-4111-a111-111111111101',
    destination_name: 'Goa Coast & Beaches',
    slug: 'baga-tide-seafood-grill-goa',
    name: 'Baga Tide Seafood Grill',
    city: 'Calangute',
    address: 'Tito’s Lane Extension, Baga, Goa',
    cuisine_type: 'Goan Seafood',
    price_range: '₹₹₹',
    avg_cost_for_two: 1800,
    open_hours: '12:00 PM – 11:30 PM',
    rating: '4.7',
    review_count: 342,
    image_url: 'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333306',
    destination_id: '11111111-1111-4111-a111-111111111104',
    destination_name: 'Udaipur — City of Lakes',
    slug: 'hawa-courtyard-dining-udaipur',
    name: 'Hawa Courtyard Dining',
    city: 'Udaipur',
    address: 'Gangaur Ghat Road, Old City, Udaipur',
    cuisine_type: 'Rajasthani Royal',
    price_range: '₹₹₹',
    avg_cost_for_two: 1600,
    open_hours: '06:00 PM – 11:00 PM',
    rating: '4.9',
    review_count: 418,
    image_url: 'https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333307',
    destination_id: '11111111-1111-4111-a111-111111111106',
    destination_name: 'Leh Ladakh High Passes',
    slug: 'snow-peak-bakery-leh',
    name: 'Snow Peak Bakery & Kitchen',
    city: 'Leh',
    address: 'Main Bazaar Road, Leh, Ladakh',
    cuisine_type: 'Cafe & Himalayan',
    price_range: '₹',
    avg_cost_for_two: 650,
    open_hours: '08:00 AM – 09:30 PM',
    rating: '4.8',
    review_count: 255,
    image_url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=80',
  },
  {
    id: '33333333-3333-4333-a333-333333333308',
    destination_id: '11111111-1111-4111-a111-111111111105',
    destination_name: 'Alleppey & Munnar Backwaters',
    slug: 'vembanad-spice-deck-alleppey',
    name: 'Vembanad Spice Deck',
    city: 'Alappuzha',
    address: 'Mullakkal Canal View, Alleppey',
    cuisine_type: 'Kerala Coastal',
    price_range: '₹₹',
    avg_cost_for_two: 1050,
    open_hours: '11:30 AM – 10:30 PM',
    rating: '4.7',
    review_count: 221,
    image_url: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1000&q=80',
  },
];

const DEMO_RESTAURANT_MENU = [
  {
    id: 'rm-1',
    item_name: 'Signature Chef Platter',
    category: 'Specials',
    description: 'Slow-cooked regional specialties served with freshly baked flatbread and chutneys.',
    price_paise: 48000,
    is_veg: true,
    image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
  },
  {
    id: 'rm-2',
    item_name: 'Chargrilled Coastal Curry',
    category: 'Main Course',
    description: 'Coconut-infused curry tempered with curry leaves, kokum, and roasted spices.',
    price_paise: 56000,
    is_veg: false,
    image_url: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=600&q=80',
  },
];

const DEMO_TOURS = [
  {
    id: '44444444-4444-4444-a444-444444444401',
    destination_id: '11111111-1111-4111-a111-111111111101',
    destination_name: 'Goa Coast & Beaches',
    destination_slug: 'goa-coast',
    city: 'Panaji',
    slug: 'goa-beach-heritage-3-day',
    title: 'Goa Beach & Heritage 3-Day Tour',
    summary: 'Explore Fontainhas, Aguada Fort, Dudhsagar Falls, and sunset cruises with seamless transfers.',
    duration_days: 3,
    price_paise: 899900,
    max_group_size: 16,
    highlights: ['Aguada Fort', 'Sunset Cruise', 'Fontainhas Walk', 'Beach Hopping'],
    inclusions: ['AC Coach Transfer', 'Breakfast Daily', 'Local Guide', 'Digital Entry Passes'],
    transport_info: 'AC Coach + Private Sunset Cruise',
    image_url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&q=80',
    rating: '4.8',
    review_count: 318,
    is_trending: true,
  },
  {
    id: '44444444-4444-4444-a444-444444444402',
    destination_id: '11111111-1111-4111-a111-111111111102',
    destination_name: 'Jaipur — The Pink City',
    destination_slug: 'jaipur-pink-city',
    city: 'Jaipur',
    slug: 'jaipur-royal-forts-2-day',
    title: 'Jaipur Royal Forts & Bazaars',
    summary: 'Guided visits to Amber Fort, Hawa Mahal, City Palace, and evening cultural dinner.',
    duration_days: 2,
    price_paise: 649900,
    max_group_size: 14,
    highlights: ['Amber Fort', 'Hawa Mahal', 'City Palace', 'Johari Bazaar'],
    inclusions: ['AC Innova Transfer', 'Expert Historian Guide', 'Entry Tickets', 'Traditional Thali'],
    transport_info: 'AC Innova + Local Guide',
    image_url: 'https://images.unsplash.com/photo-1599661046827-dacff0c0f09a?auto=format&fit=crop&w=1000&q=80',
    rating: '4.9',
    review_count: 245,
    is_trending: true,
  },
  {
    id: '44444444-4444-4444-a444-444444444403',
    destination_id: '11111111-1111-4111-a111-111111111103',
    destination_name: 'Manali & Solang Valley',
    destination_slug: 'manali-solang-valley',
    city: 'Manali',
    slug: 'manali-solang-adventure-4-day',
    title: 'Manali Snow & Solang Adventure',
    summary: 'Atal Tunnel scenic drive, Solang Valley snow activities, cafe trail, and bonfire nights.',
    duration_days: 4,
    price_paise: 1199900,
    max_group_size: 12,
    highlights: ['Atal Tunnel', 'Solang Valley', 'Old Manali Cafes', 'Bonfire Night'],
    inclusions: ['SUV Hill Transfers', '3-Star Stay', 'Breakfast & Dinner', 'Trip Captain'],
    transport_info: '4x4 SUV + Guided Mountain Transfers',
    image_url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1000&q=80',
    rating: '4.8',
    review_count: 286,
    is_trending: true,
  },
  {
    id: '44444444-4444-4444-a444-444444444404',
    destination_id: '11111111-1111-4111-a111-111111111105',
    destination_name: 'Alleppey & Munnar Backwaters',
    destination_slug: 'alleppey-backwaters',
    city: 'Alappuzha',
    slug: 'kerala-backwaters-escape-3-day',
    title: 'Kerala Backwaters Houseboat Escape',
    summary: 'Overnight deluxe houseboat cruise through Vembanad canals paired with Munnar tea hills.',
    duration_days: 3,
    price_paise: 1049900,
    max_group_size: 10,
    highlights: ['Private Houseboat', 'Tea Plantations', 'Sunset Lagoon', 'Kathakali Show'],
    inclusions: ['AC Sedan Transfer', 'Houseboat Meals', 'Cultural Pass', 'Tour Escort'],
    transport_info: 'AC Sedan + Deluxe Houseboat',
    image_url: 'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?auto=format&fit=crop&w=1000&q=80',
    rating: '4.9',
    review_count: 194,
    is_trending: true,
  },
  {
    id: '44444444-4444-4444-a444-444444444405',
    destination_id: '11111111-1111-4111-a111-111111111104',
    destination_name: 'Udaipur — City of Lakes',
    destination_slug: 'udaipur-lakes',
    city: 'Udaipur',
    slug: 'udaipur-royal-lakes-3-day',
    title: 'Udaipur Royal Lakes & Palaces',
    summary: 'Three curated days with private Lake Pichola boat cruise, City Palace tour, and rooftop Mewar dinner.',
    duration_days: 3,
    price_paise: 949900,
    max_group_size: 12,
    highlights: ['Lake Pichola Cruise', 'City Palace', 'Sajjangarh Sunset', 'Rooftop Dinner'],
    inclusions: ['AC Sedan Transfer', 'Boutique Stay', 'Breakfast Daily', 'Digital Entry Passes'],
    transport_info: 'AC Sedan + Private Lake Boat',
    image_url: 'https://images.unsplash.com/photo-1599661046827-dacff0c0f09a?auto=format&fit=crop&w=1000&q=80',
    rating: '4.9',
    review_count: 274,
    is_trending: true,
  },
  {
    id: '44444444-4444-4444-a444-444444444406',
    destination_id: '11111111-1111-4111-a111-111111111106',
    destination_name: 'Leh Ladakh High Passes',
    destination_slug: 'leh-ladakh',
    city: 'Leh',
    slug: 'leh-pangong-expedition-5-day',
    title: 'Leh Pangong & Nubra Expedition',
    summary: 'Cross Khardung La pass, camp under stars near Pangong Tso, and visit ancient cliffside monasteries.',
    duration_days: 5,
    price_paise: 1849900,
    max_group_size: 10,
    highlights: ['Pangong Lake', 'Khardung La Pass', 'Nubra Sand Dunes', 'Thiksey Monastery'],
    inclusions: ['4x4 SUV Convoy', 'Inner Line Permits', 'Breakfast & Dinner', 'Oxygen Support'],
    transport_info: '4x4 SUV + Local Expedition Leader',
    image_url: 'https://images.unsplash.com/photo-1581793745862-99fde7fa73d2?auto=format&fit=crop&w=1000&q=80',
    rating: '4.9',
    review_count: 309,
    is_trending: true,
  },
];

const DEMO_REVIEWS = [
  {
    id: '55555555-5555-4555-a555-555555555501',
    target_type: 'HOTEL',
    target_id: '22222222-2222-4222-a222-222222222201',
    rating: 5,
    title: 'Spotless rooms & instant QR check-in',
    comment: 'Scanning our digital Stay Pass at reception took ten seconds. Ocean view from the balcony was unforgettable.',
    author_name: 'Riya Sharma',
    created_at: '2026-12-10T10:15:00.000Z',
  },
  {
    id: '55555555-5555-4555-a555-555555555502',
    target_type: 'RESTAURANT',
    target_id: '33333333-3333-4333-a333-333333333302',
    rating: 5,
    title: 'Best royal thali in Jaipur',
    comment: 'Reserved our courtyard table easily. Warm hospitality, fresh dal baati churma, and relaxed ambiance.',
    author_name: 'Kabir Patel',
    created_at: '2026-12-14T18:30:00.000Z',
  },
  {
    id: '55555555-5555-4555-a555-555555555503',
    target_type: 'TOUR',
    target_id: '44444444-4444-4444-a444-444444444401',
    rating: 5,
    title: 'Smooth, well-planned 3-day Goa tour',
    comment: 'Our guide kept everything on schedule and the sunset cruise was the highlight of our entire trip.',
    author_name: 'Ananya Verma',
    created_at: '2026-12-18T14:20:00.000Z',
  },
  {
    id: '55555555-5555-4555-a555-555555555504',
    target_type: 'HOTEL',
    target_id: '22222222-2222-4222-a222-222222222202',
    rating: 5,
    title: 'Heritage charm with modern comfort',
    comment: 'Beautiful courtyard haveli in Jaipur. Rooftop breakfast overlooking the fort was amazing.',
    author_name: 'Vikram Joshi',
    created_at: '2026-12-19T09:10:00.000Z',
  },
  {
    id: '55555555-5555-4555-a555-555555555505',
    target_type: 'RESTAURANT',
    target_id: '33333333-3333-4333-a333-333333333301',
    rating: 4,
    title: 'Fresh Goan seafood & cozy vibe',
    comment: 'Loved the grilled prawns and coconut curry. Table reservation worked smoothly with zero wait.',
    author_name: 'Neha Kulkarni',
    created_at: '2026-12-20T20:05:00.000Z',
  },
  {
    id: '55555555-5555-4555-a555-555555555506',
    target_type: 'TOUR',
    target_id: '44444444-4444-4444-a444-444444444403',
    rating: 5,
    title: 'Epic Himalayan adventure',
    comment: 'Safe drivers, clean stays, and breathtaking snow views at Solang Valley and Atal Tunnel.',
    author_name: 'Siddharth Rao',
    created_at: '2026-12-21T16:40:00.000Z',
  },
];

export function getDemoCatalogFallback(rawPath: string): unknown | null {
  const [pathname, queryStr = ''] = rawPath.split('?');
  const params = new URLSearchParams(queryStr);
  const q = (params.get('q') || '').trim().toLowerCase();

  // Destinations list
  if (pathname === '/destinations') {
    const category = params.get('category') || '';
    const filtered = DEMO_DESTINATIONS.filter((d) => {
      const matchQ = !q || d.name.toLowerCase().includes(q) || d.city.toLowerCase().includes(q) || d.state.toLowerCase().includes(q);
      const matchCat = !category || category === 'All' || d.category === category;
      return matchQ && matchCat;
    });
    return { destinations: filtered, isDemoPreview: true };
  }

  // Destination detail
  if (pathname.startsWith('/destinations/')) {
    const slug = pathname.replace('/destinations/', '');
    const dest = DEMO_DESTINATIONS.find((d) => d.slug === slug) || DEMO_DESTINATIONS[0];
    return {
      destination: dest,
      attractions: DEMO_ATTRACTIONS[dest.slug] || [],
      hotels: DEMO_HOTELS.filter((h) => h.destination_slug === dest.slug),
      restaurants: DEMO_RESTAURANTS.filter((r) => r.destination_id === dest.id),
      tours: DEMO_TOURS.filter((t) => t.destination_slug === dest.slug),
      reviews: DEMO_REVIEWS,
      isDemoPreview: true,
    };
  }

  // Hotels list
  if (pathname === '/hotels') {
    const sort = params.get('sort') || 'rating';
    const filtered = DEMO_HOTELS.filter(
      (h) => !q || h.name.toLowerCase().includes(q) || h.city.toLowerCase().includes(q)
    );
    const sorted = [...filtered].sort((a, b) => {
      if (sort === 'price_asc') return a.min_price_paise - b.min_price_paise;
      if (sort === 'price_desc') return b.min_price_paise - a.min_price_paise;
      return Number(b.rating) - Number(a.rating);
    });
    return { hotels: sorted, isDemoPreview: true };
  }

  // Hotel detail
  if (pathname.startsWith('/hotels/') && pathname !== '/hotels/my-bookings' && !pathname.startsWith('/hotels/partner')) {
    const slug = pathname.replace('/hotels/', '');
    const hotel = DEMO_HOTELS.find((h) => h.slug === slug) || DEMO_HOTELS[0];
    return {
      hotel,
      rooms: DEMO_HOTEL_ROOMS(hotel.id, hotel.min_price_paise),
      foodMenu: DEMO_HOTEL_MENU,
      reviews: DEMO_REVIEWS.filter((r) => r.target_type === 'HOTEL'),
      isDemoPreview: true,
    };
  }

  // Restaurants list
  if (pathname === '/restaurants') {
    const cuisine = (params.get('cuisine') || '').trim().toLowerCase();
    const filtered = DEMO_RESTAURANTS.filter((r) => {
      const matchQ = !q || r.name.toLowerCase().includes(q) || r.city.toLowerCase().includes(q) || r.cuisine_type.toLowerCase().includes(q);
      const matchCuisine = !cuisine || cuisine === 'all' || r.cuisine_type.toLowerCase().includes(cuisine);
      return matchQ && matchCuisine;
    });
    return { restaurants: filtered, isDemoPreview: true };
  }

  // Restaurant detail
  if (pathname.startsWith('/restaurants/') && pathname !== '/restaurants/my-reservations') {
    const slug = pathname.replace('/restaurants/', '');
    const restaurant = DEMO_RESTAURANTS.find((r) => r.slug === slug) || DEMO_RESTAURANTS[0];
    return {
      restaurant,
      menu: DEMO_RESTAURANT_MENU,
      reviews: DEMO_REVIEWS.filter((r) => r.target_type === 'RESTAURANT'),
      isDemoPreview: true,
    };
  }

  // Tours list
  if (pathname === '/tours') {
    const filtered = DEMO_TOURS.filter(
      (t) => !q || t.title.toLowerCase().includes(q) || t.destination_name.toLowerCase().includes(q)
    );
    return { tours: filtered, isDemoPreview: true };
  }

  // Tour detail
  if (pathname.startsWith('/tours/') && pathname !== '/tours/my-bookings' && !pathname.startsWith('/tours/operator')) {
    const slug = pathname.replace('/tours/', '');
    const tour = DEMO_TOURS.find((t) => t.slug === slug) || DEMO_TOURS[0];
    return {
      tour,
      reviews: DEMO_REVIEWS.filter((r) => r.target_type === 'TOUR'),
      isDemoPreview: true,
    };
  }

  // Featured reviews
  if (pathname === '/reviews/featured') {
    return { reviews: DEMO_REVIEWS, isDemoPreview: true };
  }

  // Item reviews
  if (pathname === '/reviews') {
    const targetType = (params.get('targetType') || '').toUpperCase();
    const targetId = params.get('targetId') || '';
    const matches = DEMO_REVIEWS.filter(
      (r) => r.target_type === targetType && (!targetId || r.target_id === targetId)
    );
    const list = matches.length > 0 ? matches : DEMO_REVIEWS.filter((r) => r.target_type === targetType).slice(0, 1);
    const avg = list.length > 0 ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
    return {
      reviews: list.map((r) => ({ ...r, is_owner: false })),
      stats: { averageRating: Math.round(avg * 10) / 10, reviewCount: list.length },
      isDemoPreview: true,
    };
  }

  return null;
}
