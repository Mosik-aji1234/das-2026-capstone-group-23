// Fake events start with the same fields returned by the event API.
export const mockEvents = [
  {
    id: "event-lagos-design",
    title: "Lagos Design Week",
    city: "Lagos",
    venue: "Landmark Centre",
    date: "2027-02-16T10:00:00.000Z",
    status: "published",
    kind: "Design",
    description: "A day of fresh ideas, bold work, and conversations shaping the future of African design.",
    tiers: [
      { id: "tier-design-general", name: "General admission", priceKobo: 500000, capacity: 120, sold: 44 },
      { id: "tier-design-vip", name: "Studio pass", priceKobo: 2500000, capacity: 40, sold: 40 },
    ],
  },
  {
    id: "event-abuja-jazz",
    title: "Abuja Jazz Night",
    city: "Abuja",
    venue: "Arts Pavilion",
    date: "2027-01-22T18:00:00.000Z",
    status: "published",
    kind: "Live music",
    description: "An intimate evening of live jazz, new sounds, and a little room to unwind.",
    tiers: [
      { id: "tier-jazz-early", name: "Early bird", priceKobo: 180000, capacity: 30, sold: 30 },
      { id: "tier-jazz-general", name: "General admission", priceKobo: 250000, capacity: 80, sold: 51 },
    ],
  },
  {
    id: "event-ibadan-food",
    title: "Ibadan Food & Culture Fair",
    city: "Ibadan",
    venue: "Cocoa House Gardens",
    date: "2027-03-05T11:00:00.000Z",
    status: "published",
    kind: "Food & culture",
    description: "A generous table of local flavours, makers, music, and stories from across the region.",
    tiers: [
      { id: "tier-food-general", name: "Day pass", priceKobo: 100000, capacity: 200, sold: 38 },
      { id: "tier-food-family", name: "Family pass", priceKobo: 350000, capacity: 60, sold: 14 },
    ],
  },
  {
    id: "event-lagos-creators",
    title: "Lagos Creators Meetup",
    city: "Lagos",
    venue: "The Workshop, Yaba",
    date: "2027-01-09T09:00:00.000Z",
    status: "published",
    kind: "Community",
    description: "A sold-out get-together for people who make things, share ideas, and build together.",
    tiers: [
      { id: "tier-creators-general", name: "Community pass", priceKobo: 0, capacity: 45, sold: 45 },
    ],
  },
];

// Keep checkout bookings separate from the static sample event descriptions.
export const mockBookings = new Map();
