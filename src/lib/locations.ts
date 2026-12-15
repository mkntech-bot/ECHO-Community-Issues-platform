export interface CommunityCoord {
  name: string;
  lat: number;
  lng: number;
}

export interface DistrictEntry {
  name: string;
  communities: CommunityCoord[];
}

export interface RegionEntry {
  name: string;
  districts: DistrictEntry[];
}

export interface CountryEntry {
  name: string;
  dialCode: string;
  center: [number, number];
  zoom: number;
  regions: RegionEntry[];
}

export const INTERNATIONAL_LOCATIONS: CountryEntry[] = [
  {
    name: 'Ghana',
    dialCode: '+233',
    center: [5.6037, -0.187],
    zoom: 7,
    regions: [
      {
        name: 'Central Region',
        districts: [
          {
            name: 'Cape Coast Metropolitan',
            communities: [
              {name: 'Cape Coast', lat: 5.1053, lng: -1.2466},
              {name: 'Abura', lat: 5.1342, lng: -1.2415},
              {name: 'Pedu', lat: 5.1267, lng: -1.2708},
              {name: 'Bakaano', lat: 5.1072, lng: -1.2538},
              {name: 'Kakumdo', lat: 5.1391, lng: -1.2524},
            ],
          },
          {
            name: 'Komenda-Edina-Eguafo-Abirem',
            communities: [
              {name: 'Elmina', lat: 5.0847, lng: -1.3509},
              {name: 'Komenda', lat: 5.0525, lng: -1.4912},
            ],
          },
        ],
      },
      {
        name: 'Greater Accra Region',
        districts: [
          {
            name: 'Accra Metropolitan',
            communities: [
              {name: 'Osu', lat: 5.556, lng: -0.175},
              {name: 'Jamestown', lat: 5.534, lng: -0.212},
              {name: 'Kaneshie', lat: 5.568, lng: -0.236},
            ],
          },
          {
            name: 'La Nkwantanang Madina Municipal',
            communities: [
              {name: 'Madina', lat: 5.6797, lng: -0.1669},
              {name: 'Adenta', lat: 5.7069, lng: -0.1592},
            ],
          },
        ],
      },
      {
        name: 'Ashanti Region',
        districts: [
          {
            name: 'Kumasi Metropolitan',
            communities: [
              {name: 'Adum', lat: 6.6885, lng: -1.6244},
              {name: 'Bantama', lat: 6.7042, lng: -1.6352},
              {name: 'Asafo', lat: 6.6821, lng: -1.6119},
            ],
          },
        ],
      },
      {
        name: 'Northern Region',
        districts: [
          {
            name: 'Tamale Metropolitan',
            communities: [
              {name: 'Tamale Central', lat: 9.4034, lng: -0.8424},
              {name: 'Lamashegu', lat: 9.3895, lng: -0.8439},
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Nigeria',
    dialCode: '+234',
    center: [9.082, 8.6753],
    zoom: 6,
    regions: [
      {
        name: 'Lagos State',
        districts: [
          {
            name: 'Ikeja',
            communities: [
              {name: 'Ikeja', lat: 6.6018, lng: 3.3515},
              {name: 'Alausa', lat: 6.6152, lng: 3.3586},
              {name: 'Ogba', lat: 6.6311, lng: 3.3412},
            ],
          },
          {
            name: 'Surulere',
            communities: [
              {name: 'Surulere', lat: 6.4969, lng: 3.3553},
              {name: 'Bode Thomas', lat: 6.4922, lng: 3.3578},
            ],
          },
        ],
      },
      {
        name: 'Federal Capital Territory',
        districts: [
          {
            name: 'Abuja Municipal',
            communities: [
              {name: 'Wuse', lat: 9.0765, lng: 7.479},
              {name: 'Garki', lat: 9.0338, lng: 7.4936},
            ],
          },
        ],
      },
      {
        name: 'Oyo State',
        districts: [
          {
            name: 'Ibadan North',
            communities: [
              {name: 'Bodija', lat: 7.4255, lng: 3.9102},
              {name: 'Agodi', lat: 7.4055, lng: 3.913},
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'United Kingdom',
    dialCode: '+44',
    center: [53.4808, -2.2426],
    zoom: 6,
    regions: [
      {
        name: 'Greater Manchester',
        districts: [
          {
            name: 'Manchester City Council',
            communities: [
              {name: 'Manchester', lat: 53.4808, lng: -2.2426},
              {name: 'Ancoats', lat: 53.4835, lng: -2.2248},
              {name: 'Didsbury', lat: 53.4173, lng: -2.2314},
            ],
          },
        ],
      },
      {
        name: 'Greater London',
        districts: [
          {
            name: 'Camden',
            communities: [
              {name: 'Camden Town', lat: 51.539, lng: -0.1426},
              {name: 'Bloomsbury', lat: 51.5229, lng: -0.1286},
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Kenya',
    dialCode: '+254',
    center: [-1.2921, 36.8219],
    zoom: 6,
    regions: [
      {
        name: 'Nairobi County',
        districts: [
          {
            name: 'Westlands',
            communities: [
              {name: 'Westlands', lat: -1.2647, lng: 36.802},
              {name: 'Kilimani', lat: -1.2925, lng: 36.7875},
            ],
          },
        ],
      },
      {
        name: 'Mombasa County',
        districts: [
          {
            name: 'Mvita',
            communities: [{name: 'Mombasa Island', lat: -4.0435, lng: 39.6682}],
          },
        ],
      },
    ],
  },
  {
    name: 'South Africa',
    dialCode: '+27',
    center: [-33.9249, 18.4241],
    zoom: 6,
    regions: [
      {
        name: 'Western Cape',
        districts: [
          {
            name: 'City of Cape Town',
            communities: [
              {name: 'Cape Town CBD', lat: -33.9249, lng: 18.4241},
              {name: 'Khayelitsha', lat: -34.0385, lng: 18.667},
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'United States',
    dialCode: '+1',
    center: [39.8283, -98.5795],
    zoom: 4,
    regions: [
      {
        name: 'New York',
        districts: [
          {
            name: 'Kings County',
            communities: [{name: 'Brooklyn', lat: 40.6782, lng: -73.9442}],
          },
        ],
      },
      {
        name: 'Illinois',
        districts: [
          {
            name: 'Cook County',
            communities: [{name: 'Chicago', lat: 41.8781, lng: -87.6298}],
          },
        ],
      },
    ],
  },
  {
    name: 'Canada',
    dialCode: '+1',
    center: [43.6532, -79.3832],
    zoom: 5,
    regions: [
      {
        name: 'Ontario',
        districts: [
          {
            name: 'Toronto',
            communities: [{name: 'Downtown Toronto', lat: 43.6532, lng: -79.3832}],
          },
        ],
      },
    ],
  },
  {
    name: 'India',
    dialCode: '+91',
    center: [12.9716, 77.5946],
    zoom: 5,
    regions: [
      {
        name: 'Karnataka',
        districts: [
          {
            name: 'Bengaluru Urban',
            communities: [{name: 'Indiranagar', lat: 12.9784, lng: 77.6408}],
          },
        ],
      },
    ],
  },
];

export function findCommunityCoords(
  countryName: string,
  regionName: string,
  districtName: string,
  communityName: string,
): {lat: number; lng: number} | null {
  const c = INTERNATIONAL_LOCATIONS.find(
    (item) => item.name.toLowerCase() === countryName.trim().toLowerCase(),
  );
  if (!c) return null;

  for (const reg of c.regions) {
    if (regionName && reg.name.toLowerCase() !== regionName.trim().toLowerCase()) continue;
    for (const dist of reg.districts) {
      if (districtName && dist.name.toLowerCase() !== districtName.trim().toLowerCase()) continue;
      const comm = dist.communities.find(
        (cm) => cm.name.toLowerCase() === communityName.trim().toLowerCase(),
      );
      if (comm) return {lat: comm.lat, lng: comm.lng};
    }
  }

  for (const reg of c.regions) {
    for (const dist of reg.districts) {
      const comm = dist.communities.find(
        (cm) => cm.name.toLowerCase() === communityName.trim().toLowerCase(),
      );
      if (comm) return {lat: comm.lat, lng: comm.lng};
    }
  }

  return {lat: c.center[0], lng: c.center[1]};
}
