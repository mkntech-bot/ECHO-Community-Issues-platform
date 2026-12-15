import {WORLD_COUNTRIES, type WorldCountryMeta} from './worldCountries';

export {WORLD_COUNTRIES, type WorldCountryMeta};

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

export interface RegionCommunityOption {
  name: string;
  district: string;
  lat: number;
  lng: number;
}

export const INTERNATIONAL_LOCATIONS: CountryEntry[] = [
  {
    name: 'Ghana',
    dialCode: '+233',
    center: [7.9465, -1.0232],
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
              {name: 'Amamoma', lat: 5.1182, lng: -1.2874},
              {name: 'Apewosika', lat: 5.1135, lng: -1.2852},
              {name: 'Kwaprow', lat: 5.1264, lng: -1.2921},
              {name: 'Akotokyir', lat: 5.1462, lng: -1.2755},
              {name: 'Nkanfoa', lat: 5.1456, lng: -1.2476},
              {name: 'Efutu', lat: 5.1588, lng: -1.2644},
              {name: 'Siwdu', lat: 5.1194, lng: -1.2512},
              {name: 'Kotokuraba', lat: 5.1086, lng: -1.2461},
              {name: 'Tantri', lat: 5.1112, lng: -1.2442},
              {name: 'Ola', lat: 5.1066, lng: -1.2725},
              {name: 'Duakor', lat: 5.1008, lng: -1.2882},
              {name: 'Eyifua', lat: 5.1258, lng: -1.2369},
              {name: 'London Bridge', lat: 5.1038, lng: -1.2478},
            ],
          },
          {
            name: 'Komenda-Edina-Eguafo-Abirem',
            communities: [
              {name: 'Elmina', lat: 5.0847, lng: -1.3509},
              {name: 'Komenda', lat: 5.0525, lng: -1.4912},
              {name: 'Ankaful', lat: 5.1292, lng: -1.3264},
              {name: 'Brenu Akyinim', lat: 5.0684, lng: -1.4046},
              {name: 'Abrem Agona', lat: 5.1612, lng: -1.3758},
              {name: 'Kissi', lat: 5.1128, lng: -1.4342},
              {name: 'Bantuma', lat: 5.0858, lng: -1.3556},
              {name: 'Pershie', lat: 5.0875, lng: -1.3638},
              {name: 'Dominase (KEEA)', lat: 5.1185, lng: -1.4665},
            ],
          },
          {
            name: 'Effutu Municipal',
            communities: [
              {name: 'Winneba', lat: 5.3511, lng: -0.6231},
              {name: 'Sankor', lat: 5.3624, lng: -0.6318},
              {name: 'Nsuekyir', lat: 5.3946, lng: -0.6425},
              {name: 'Pomadze', lat: 5.4122, lng: -0.6512},
              {name: 'Ateitu', lat: 5.3885, lng: -0.6584},
              {name: 'Woarabeba', lat: 5.3352, lng: -0.6596},
              {name: 'Gyangyanadze', lat: 5.3675, lng: -0.6571},
            ],
          },
          {
            name: 'Awutu Senya East Municipal',
            communities: [
              {name: 'Kasoa', lat: 5.5345, lng: -0.4168},
              {name: 'Ofaakor', lat: 5.5432, lng: -0.4335},
              {name: 'Iron City', lat: 5.5248, lng: -0.4402},
              {name: 'CP (Kasoa)', lat: 5.5318, lng: -0.4096},
              {name: 'Walantu', lat: 5.5521, lng: -0.4314},
              {name: 'Nyanyano Kakraba', lat: 5.5122, lng: -0.4228},
              {name: 'Adam Nana', lat: 5.5378, lng: -0.4254},
              {name: 'Lamptey Mills', lat: 5.5294, lng: -0.4068},
            ],
          },
          {
            name: 'Awutu Senya West',
            communities: [
              {name: 'Awutu Breku', lat: 5.5326, lng: -0.5872},
              {name: 'Bawjiase', lat: 5.6624, lng: -0.5256},
              {name: 'Senya Beraku', lat: 5.3928, lng: -0.4945},
              {name: 'Bontrase', lat: 5.5882, lng: -0.5314},
              {name: 'Papaase', lat: 5.5572, lng: -0.5042},
            ],
          },
          {
            name: 'Gomoa East',
            communities: [
              {name: 'Potsin', lat: 5.4876, lng: -0.5364},
              {name: 'Buduburam', lat: 5.5236, lng: -0.4648},
              {name: 'Gomoa Fetteh', lat: 5.4242, lng: -0.4692},
              {name: 'Nyanyano', lat: 5.4975, lng: -0.4112},
              {name: 'Gomoa Dominase', lat: 5.4698, lng: -0.5625},
              {name: 'Ojobi', lat: 5.4984, lng: -0.5054},
            ],
          },
          {
            name: 'Gomoa Central',
            communities: [
              {name: 'Afransi', lat: 5.4852, lng: -0.6634},
              {name: 'Gomoa Aboso', lat: 5.4678, lng: -0.6425},
              {name: 'Ekwamkrom', lat: 5.4486, lng: -0.6845},
              {name: 'Mangoase (Gomoa)', lat: 5.5092, lng: -0.6788},
            ],
          },
          {
            name: 'Gomoa West',
            communities: [
              {name: 'Apam', lat: 5.2848, lng: -0.7371},
              {name: 'Mumford', lat: 5.2608, lng: -0.7614},
              {name: 'Dawurampong', lat: 5.3672, lng: -0.7885},
              {name: 'Ankamu', lat: 5.3248, lng: -0.7524},
              {name: 'Dego', lat: 5.2521, lng: -0.7932},
            ],
          },
          {
            name: 'Mfantseman Municipal',
            communities: [
              {name: 'Saltpond', lat: 5.2091, lng: -1.0606},
              {name: 'Mankessim', lat: 5.2742, lng: -1.0156},
              {name: 'Anomabo', lat: 5.1742, lng: -1.1192},
              {name: 'Biriwa', lat: 5.1586, lng: -1.1484},
              {name: 'Yamoransa', lat: 5.1618, lng: -1.1862},
              {name: 'Abandze', lat: 5.1904, lng: -1.0938},
              {name: 'Kormantse', lat: 5.1956, lng: -1.0842},
            ],
          },
          {
            name: 'Ekumfi',
            communities: [
              {name: 'Essarkyir', lat: 5.2564, lng: -0.9228},
              {name: 'Eyisam', lat: 5.2492, lng: -0.9585},
              {name: 'Otuam', lat: 5.2178, lng: -0.8442},
              {name: 'Ekrawfo', lat: 5.2384, lng: -0.9012},
              {name: 'Narkwa', lat: 5.2054, lng: -0.9462},
            ],
          },
          {
            name: 'Abura-Asebu-Kwamankese',
            communities: [
              {name: 'Abura Dunkwa', lat: 5.3372, lng: -1.1746},
              {name: 'Moree', lat: 5.1342, lng: -1.1965},
              {name: 'Asebu', lat: 5.2188, lng: -1.2164},
              {name: 'Abakrampa', lat: 5.2464, lng: -1.2186},
              {name: 'Amosima', lat: 5.2742, lng: -1.2014},
            ],
          },
          {
            name: 'Agona West Municipal',
            communities: [
              {name: 'Agona Swedru', lat: 5.5371, lng: -0.6998},
              {name: 'Nyakrom', lat: 5.5964, lng: -0.7745},
              {name: 'Bobikuma', lat: 5.6228, lng: -0.7358},
              {name: 'Abodom', lat: 5.5682, lng: -0.7421},
            ],
          },
          {
            name: 'Agona East',
            communities: [
              {name: 'Nsaba', lat: 5.6478, lng: -0.7512},
              {name: 'Agona Duakwa', lat: 5.6295, lng: -0.7032},
              {name: 'Kwanyako', lat: 5.5522, lng: -0.6258},
              {name: 'Mankrong', lat: 5.6312, lng: -0.6648},
            ],
          },
          {
            name: 'Assin Central Municipal',
            communities: [
              {name: 'Assin Fosu', lat: 5.7012, lng: -1.2866},
              {name: 'Assin Dompim', lat: 5.6768, lng: -1.2804},
              {name: 'Assin Nyankomasi', lat: 5.6392, lng: -1.2684},
            ],
          },
          {
            name: 'Assin North',
            communities: [
              {name: 'Assin Bereku', lat: 5.8162, lng: -1.3264},
              {name: 'Assin Praso', lat: 5.9308, lng: -1.3752},
              {name: 'Kushea', lat: 5.8758, lng: -1.3512},
            ],
          },
          {
            name: 'Assin South',
            communities: [
              {name: 'Nsuaem Kyekyewere', lat: 5.4754, lng: -1.2192},
              {name: 'Assin Manso', lat: 5.5408, lng: -1.2426},
              {name: 'Nyankumasi Ahenkro', lat: 5.4248, lng: -1.1992},
            ],
          },
          {
            name: 'Asikuma-Odoben-Brakwa',
            communities: [
              {name: 'Breman Asikuma', lat: 5.5812, lng: -0.9854},
              {name: 'Odoben', lat: 5.6378, lng: -0.9225},
              {name: 'Brakwa', lat: 5.6624, lng: -0.9882},
              {name: 'Bedum', lat: 5.5242, lng: -1.0048},
            ],
          },
          {
            name: 'Ajumako-Enyan-Essiam',
            communities: [
              {name: 'Ajumako', lat: 5.4488, lng: -0.9632},
              {name: 'Bisease', lat: 5.4892, lng: -0.9465},
              {name: 'Enyan Denkyira', lat: 5.3824, lng: -1.0318},
              {name: 'Enyan Abaasa', lat: 5.4058, lng: -1.0056},
            ],
          },
          {
            name: 'Twifo Atti-Morkwa',
            communities: [
              {name: 'Twifo Praso', lat: 5.6114, lng: -1.5528},
              {name: 'Twifo Agona', lat: 5.5418, lng: -1.5314},
              {name: 'Mampong (Twifo)', lat: 5.6682, lng: -1.5174},
            ],
          },
          {
            name: 'Twifo Hemang Lower Denkyira',
            communities: [
              {name: 'Twifo Hemang', lat: 5.3982, lng: -1.4918},
              {name: 'Jukwa', lat: 5.2662, lng: -1.3664},
              {name: 'Wawase', lat: 5.4426, lng: -1.4822},
            ],
          },
          {
            name: 'Upper Denkyira East Municipal',
            communities: [
              {name: 'Dunkwa-on-Offin', lat: 5.9656, lng: -1.7804},
              {name: 'Kyekyewere', lat: 5.9102, lng: -1.7518},
              {name: 'Buabin', lat: 5.9845, lng: -1.7342},
            ],
          },
          {
            name: 'Upper Denkyira West',
            communities: [
              {name: 'Diaso', lat: 6.1354, lng: -2.0118},
              {name: 'Dominase (Denkyira)', lat: 6.0712, lng: -1.9642},
              {name: 'Maudaso', lat: 6.1822, lng: -2.0445},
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
              {name: 'Makola', lat: 5.5476, lng: -0.2072},
              {name: 'Korle Bu', lat: 5.5378, lng: -0.2274},
              {name: 'Mamprobi', lat: 5.5364, lng: -0.2448},
              {name: 'Chorkor', lat: 5.5295, lng: -0.2386},
              {name: 'Laterbiokorshie', lat: 5.5488, lng: -0.2402},
              {name: 'Abossey Okai', lat: 5.5542, lng: -0.2286},
              {name: 'Mataheko', lat: 5.5608, lng: -0.2454},
            ],
          },
          {
            name: 'Korle Klottey Municipal',
            communities: [
              {name: 'Adabraka', lat: 5.5594, lng: -0.2068},
              {name: 'Asylum Down', lat: 5.5662, lng: -0.2036},
              {name: 'Ridge', lat: 5.5624, lng: -0.1942},
              {name: 'Circle', lat: 5.5698, lng: -0.2122},
            ],
          },
          {
            name: 'Ayawaso West Municipal',
            communities: [
              {name: 'East Legon', lat: 5.6358, lng: -0.1574},
              {name: 'Dzorwulu', lat: 5.6114, lng: -0.1958},
              {name: 'Airport Residential', lat: 5.6054, lng: -0.1754},
              {name: 'Roman Ridge', lat: 5.5952, lng: -0.1902},
              {name: 'Legon', lat: 5.6506, lng: -0.1869},
              {name: 'Abelemkpe', lat: 5.6058, lng: -0.2144},
            ],
          },
          {
            name: 'Ayawaso Central / East / North',
            communities: [
              {name: 'Nima', lat: 5.5812, lng: -0.1972},
              {name: 'Maamobi', lat: 5.5892, lng: -0.1968},
              {name: 'Alajo', lat: 5.5978, lng: -0.2176},
              {name: 'Kotobabi', lat: 5.5924, lng: -0.2082},
              {name: 'Kokomlemle', lat: 5.5738, lng: -0.2094},
              {name: 'Pig Farm', lat: 5.5958, lng: -0.2016},
            ],
          },
          {
            name: 'Ablekuma West / Central / North',
            communities: [
              {name: 'Dansoman', lat: 5.5458, lng: -0.2624},
              {name: 'Odorkor', lat: 5.5784, lng: -0.2642},
              {name: 'Darkuman', lat: 5.5844, lng: -0.2498},
              {name: 'Kwashieman', lat: 5.5882, lng: -0.2704},
              {name: 'Awoshie', lat: 5.5878, lng: -0.2852},
              {name: 'Sakaman', lat: 5.5678, lng: -0.2672},
            ],
          },
          {
            name: 'Okaikwei North / South',
            communities: [
              {name: 'Achimota', lat: 5.6184, lng: -0.2286},
              {name: 'Tesano', lat: 5.5982, lng: -0.2288},
              {name: 'Abeka', lat: 5.5948, lng: -0.2414},
              {name: 'Lapaz', lat: 5.6054, lng: -0.2512},
              {name: 'Bubuashie', lat: 5.5752, lng: -0.2388},
              {name: 'North Kaneshie', lat: 5.5806, lng: -0.2328},
            ],
          },
          {
            name: 'La Dade-Kotopon Municipal',
            communities: [
              {name: 'Labone', lat: 5.5656, lng: -0.1682},
              {name: 'Cantonments', lat: 5.5778, lng: -0.1724},
              {name: 'La', lat: 5.5616, lng: -0.1518},
              {name: 'Tse Addo', lat: 5.5724, lng: -0.1386},
            ],
          },
          {
            name: 'Ledzokuku Municipal',
            communities: [
              {name: 'Teshie', lat: 5.5844, lng: -0.1062},
              {name: 'Teshie Nungua Estates', lat: 5.6004, lng: -0.0982},
              {name: 'Tsuibleoo', lat: 5.6088, lng: -0.1142},
            ],
          },
          {
            name: 'Krowor Municipal',
            communities: [
              {name: 'Nungua', lat: 5.6022, lng: -0.0752},
              {name: 'Baatsona', lat: 5.6238, lng: -0.0884},
              {name: 'Spintex', lat: 5.6304, lng: -0.1032},
            ],
          },
          {
            name: 'Tema Metropolitan',
            communities: [
              {name: 'Tema Community 1', lat: 5.6678, lng: -0.0086},
              {name: 'Tema Community 2', lat: 5.6542, lng: -0.0158},
              {name: 'Tema Community 4', lat: 5.6632, lng: -0.0234},
              {name: 'Tema Community 7', lat: 5.6762, lng: -0.0148},
              {name: 'Tema Community 9', lat: 5.6828, lng: -0.0228},
              {name: 'Tema Community 11', lat: 5.6914, lng: -0.0182},
              {name: 'Tema New Town', lat: 5.6572, lng: 0.0184},
            ],
          },
          {
            name: 'Tema West Municipal',
            communities: [
              {name: 'Sakumono', lat: 5.6232, lng: -0.0568},
              {name: 'Lashibi', lat: 5.6474, lng: -0.0642},
              {name: 'Klagon', lat: 5.6368, lng: -0.0488},
              {name: 'Community 18', lat: 5.6408, lng: -0.0782},
            ],
          },
          {
            name: 'Ashaiman Municipal',
            communities: [
              {name: 'Ashaiman', lat: 5.6932, lng: -0.0324},
              {name: 'Tulaku', lat: 5.7024, lng: -0.0368},
              {name: 'Lebanon (Ashaiman)', lat: 5.6968, lng: -0.0456},
              {name: 'Zenu', lat: 5.7142, lng: -0.0472},
            ],
          },
          {
            name: 'La Nkwantanang Madina Municipal',
            communities: [
              {name: 'Madina', lat: 5.6797, lng: -0.1669},
              {name: 'Haatso', lat: 5.6712, lng: -0.2054},
              {name: 'Oyarifa', lat: 5.7648, lng: -0.1752},
              {name: 'Pantang', lat: 5.7204, lng: -0.1846},
            ],
          },
          {
            name: 'Adentan Municipal',
            communities: [
              {name: 'Adenta', lat: 5.7069, lng: -0.1592},
              {name: 'Frafraha', lat: 5.7364, lng: -0.1564},
              {name: 'Ashaley Botwe', lat: 5.6762, lng: -0.1304},
              {name: 'Ogbojo', lat: 5.6648, lng: -0.1456},
            ],
          },
          {
            name: 'Ga East Municipal',
            communities: [
              {name: 'Abokobi', lat: 5.7346, lng: -0.2004},
              {name: 'Dome', lat: 5.6484, lng: -0.2338},
              {name: 'Taifa', lat: 5.6562, lng: -0.2528},
              {name: 'Kwabenya', lat: 5.6948, lng: -0.2374},
              {name: 'Atomic', lat: 5.6694, lng: -0.2148},
            ],
          },
          {
            name: 'Ga West Municipal',
            communities: [
              {name: 'Amasaman', lat: 5.7024, lng: -0.3008},
              {name: 'Pokuase', lat: 5.6894, lng: -0.2852},
              {name: 'Sarpeiman', lat: 5.7248, lng: -0.3084},
            ],
          },
          {
            name: 'Ga North Municipal',
            communities: [
              {name: 'Ofankor', lat: 5.6542, lng: -0.2698},
              {name: 'Sowutuom', lat: 5.6224, lng: -0.2738},
              {name: 'Pobiman', lat: 5.6782, lng: -0.2764},
            ],
          },
          {
            name: 'Ga Central Municipal',
            communities: [
              {name: 'Anyaa', lat: 5.6052, lng: -0.2924},
              {name: 'Ablekuma', lat: 5.6018, lng: -0.3124},
              {name: 'Santa Maria', lat: 5.6024, lng: -0.2762},
              {name: 'Chantan', lat: 5.6128, lng: -0.2642},
            ],
          },
          {
            name: 'Ga South Municipal',
            communities: [
              {name: 'Weija', lat: 5.5688, lng: -0.3358},
              {name: 'Bortianor', lat: 5.5244, lng: -0.3548},
              {name: 'Kokrobite', lat: 5.4956, lng: -0.3698},
              {name: 'Ngleshie Amanfro', lat: 5.5452, lng: -0.3912},
            ],
          },
          {
            name: 'Kpone Katamanso Municipal',
            communities: [
              {name: 'Kpone', lat: 5.6914, lng: 0.0568},
              {name: 'Oyibi', lat: 5.7882, lng: -0.1048},
              {name: 'Michel Camp', lat: 5.7254, lng: -0.0258},
            ],
          },
          {
            name: 'Ningo-Prampram',
            communities: [
              {name: 'Prampram', lat: 5.7098, lng: 0.1072},
              {name: 'Dawhenya', lat: 5.7478, lng: 0.0442},
              {name: 'Afienya', lat: 5.7924, lng: -0.0086},
              {name: 'Old Ningo', lat: 5.7458, lng: 0.1752},
            ],
          },
          {
            name: 'Shai-Osudoku',
            communities: [
              {name: 'Dodowa', lat: 5.8814, lng: -0.0978},
              {name: 'Asutsuare', lat: 6.0884, lng: 0.1942},
            ],
          },
          {
            name: 'Ada East / West',
            communities: [
              {name: 'Ada Foah', lat: 5.7746, lng: 0.6348},
              {name: 'Kasseh', lat: 5.8294, lng: 0.5624},
              {name: 'Sege', lat: 5.8768, lng: 0.3542},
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
              {name: 'Amakom', lat: 6.6872, lng: -1.6024},
              {name: 'Nhyiaeso', lat: 6.6712, lng: -1.6284},
              {name: 'Santasi', lat: 6.6548, lng: -1.6346},
              {name: 'Patasi', lat: 6.6754, lng: -1.6512},
              {name: 'Manhyia', lat: 6.7046, lng: -1.6152},
            ],
          },
          {
            name: 'Oforikrom Municipal',
            communities: [
              {name: 'Oforikrom', lat: 6.6838, lng: -1.5844},
              {name: 'Ayeduase', lat: 6.6714, lng: -1.5528},
              {name: 'Kentinkrono', lat: 6.6788, lng: -1.5396},
              {name: 'Bomso', lat: 6.6812, lng: -1.5732},
              {name: 'KNUST', lat: 6.6745, lng: -1.5716},
            ],
          },
          {
            name: 'Asokwa Municipal',
            communities: [
              {name: 'Asokwa', lat: 6.6698, lng: -1.6064},
              {name: 'Ahinsan', lat: 6.6634, lng: -1.5948},
              {name: 'Atonsu', lat: 6.6498, lng: -1.5934},
              {name: 'Kaase', lat: 6.6518, lng: -1.6118},
            ],
          },
          {
            name: 'Kwadaso / Suame / Old Tafo',
            communities: [
              {name: 'Kwadaso', lat: 6.6914, lng: -1.6552},
              {name: 'Tanoso', lat: 6.7046, lng: -1.6762},
              {name: 'Suame', lat: 6.7164, lng: -1.6274},
              {name: 'Old Tafo', lat: 6.7318, lng: -1.6122},
              {name: 'Aboabo', lat: 6.6962, lng: -1.6004},
            ],
          },
          {
            name: 'Ejisu Municipal',
            communities: [
              {name: 'Ejisu', lat: 6.7214, lng: -1.4648},
              {name: 'Fumesua', lat: 6.7118, lng: -1.5112},
              {name: 'Juaben', lat: 6.8204, lng: -1.4306},
            ],
          },
          {
            name: 'Obuasi Municipal',
            communities: [
              {name: 'Obuasi', lat: 6.2024, lng: -1.6682},
              {name: 'Tutuka', lat: 6.2118, lng: -1.6518},
              {name: 'Wawasi', lat: 6.1912, lng: -1.6594},
            ],
          },
          {
            name: 'Mampong / Bekwai / Konongo',
            communities: [
              {name: 'Mampong', lat: 7.0628, lng: -1.4004},
              {name: 'Bekwai', lat: 6.4534, lng: -1.5786},
              {name: 'Konongo', lat: 6.6168, lng: -1.2164},
              {name: 'Offinso', lat: 6.9498, lng: -1.6612},
              {name: 'Nkawie', lat: 6.6664, lng: -1.7876},
            ],
          },
        ],
      },
      {
        name: 'Eastern Region',
        districts: [
          {
            name: 'New Juaben South / North',
            communities: [
              {name: 'Koforidua', lat: 6.0941, lng: -0.2591},
              {name: 'Effiduase', lat: 6.1156, lng: -0.2512},
              {name: 'Adweso', lat: 6.0818, lng: -0.2684},
              {name: 'Oyoko', lat: 6.1394, lng: -0.2672},
            ],
          },
          {
            name: 'Akuapem North / South / Nsawam',
            communities: [
              {name: 'Akropong', lat: 5.9752, lng: -0.0884},
              {name: 'Aburi', lat: 5.8478, lng: -0.1752},
              {name: 'Mampong-Akuapem', lat: 5.9182, lng: -0.1304},
              {name: 'Nsawam', lat: 5.8088, lng: -0.3514},
            ],
          },
          {
            name: 'Suhum / Kwahu / Krobo / Birim',
            communities: [
              {name: 'Suhum', lat: 6.0384, lng: -0.4518},
              {name: 'Nkawkaw', lat: 6.5514, lng: -0.7662},
              {name: 'Mpraeso', lat: 6.5912, lng: -0.7338},
              {name: 'Abetifi', lat: 6.6736, lng: -0.7458},
              {name: 'Somanya', lat: 6.1038, lng: -0.0114},
              {name: 'Odumase-Krobo', lat: 6.1436, lng: 0.0148},
              {name: 'Kyebi', lat: 6.1652, lng: -0.5536},
              {name: 'Akim Oda', lat: 5.9268, lng: -0.9858},
              {name: 'Asamankese', lat: 5.8602, lng: -0.6634},
            ],
          },
        ],
      },
      {
        name: 'Western Region',
        districts: [
          {
            name: 'Sekondi-Takoradi Metropolitan',
            communities: [
              {name: 'Takoradi', lat: 4.8975, lng: -1.7604},
              {name: 'Sekondi', lat: 4.934, lng: -1.7137},
              {name: 'Effiakuma', lat: 4.9182, lng: -1.7712},
              {name: 'Anaji', lat: 4.9228, lng: -1.7874},
              {name: 'Kojokrom', lat: 4.9502, lng: -1.7378},
              {name: 'Essikado', lat: 4.9484, lng: -1.7098},
            ],
          },
          {
            name: 'Effia-Kwesimintsim',
            communities: [
              {name: 'Kwesimintsim', lat: 4.9096, lng: -1.7898},
              {name: 'Apremdo', lat: 4.9024, lng: -1.8058},
            ],
          },
          {
            name: 'Tarkwa / Ahanta / Nzema',
            communities: [
              {name: 'Tarkwa', lat: 5.3018, lng: -1.9936},
              {name: 'Agona Nkwanta', lat: 4.8884, lng: -1.9642},
              {name: 'Shama', lat: 5.0168, lng: -1.6296},
              {name: 'Axim', lat: 4.8668, lng: -2.2408},
              {name: 'Half Assini', lat: 5.0532, lng: -2.8784},
            ],
          },
        ],
      },
      {
        name: 'Western North Region',
        districts: [
          {
            name: 'Sefwi Wiawso / Bibiani / Juaboso',
            communities: [
              {name: 'Sefwi Wiawso', lat: 6.2158, lng: -2.4852},
              {name: 'Dwinase', lat: 6.2124, lng: -2.4784},
              {name: 'Bibiani', lat: 6.4634, lng: -2.3194},
              {name: 'Sefwi Bekwai', lat: 6.2004, lng: -2.3268},
              {name: 'Juaboso', lat: 6.3324, lng: -2.8308},
              {name: 'Enchi', lat: 5.8224, lng: -2.8234},
            ],
          },
        ],
      },
      {
        name: 'Volta Region',
        districts: [
          {
            name: 'Ho Municipal',
            communities: [
              {name: 'Ho', lat: 6.6101, lng: 0.4703},
              {name: 'Bankoe', lat: 6.6054, lng: 0.4672},
              {name: 'Ho Housing', lat: 6.6022, lng: 0.4812},
              {name: 'Sokode', lat: 6.5974, lng: 0.4228},
            ],
          },
          {
            name: 'Hohoe / Kpando / Ketu / Keta / Sogakope',
            communities: [
              {name: 'Hohoe', lat: 7.1518, lng: 0.4736},
              {name: 'Kpando', lat: 6.9954, lng: 0.2932},
              {name: 'Aflao', lat: 6.1198, lng: 1.1904},
              {name: 'Denu', lat: 6.1012, lng: 1.1478},
              {name: 'Keta', lat: 5.9178, lng: 0.9878},
              {name: 'Anloga', lat: 5.7948, lng: 0.8974},
              {name: 'Sogakope', lat: 6.0048, lng: 0.5978},
              {name: 'Akatsi', lat: 6.1284, lng: 0.8054},
            ],
          },
        ],
      },
      {
        name: 'Oti Region',
        districts: [
          {
            name: 'Krachi / Nkwanta / Jasikan',
            communities: [
              {name: 'Dambai', lat: 8.0686, lng: 0.1788},
              {name: 'Kete Krachi', lat: 7.7936, lng: -0.0504},
              {name: 'Nkwanta', lat: 8.2598, lng: 0.5174},
              {name: 'Jasikan', lat: 7.4078, lng: 0.4712},
              {name: 'Kadjebi', lat: 7.5268, lng: 0.4774},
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
              {name: 'Aboabo (Tamale)', lat: 9.4086, lng: -0.8318},
              {name: 'Kalpohin', lat: 9.4234, lng: -0.8584},
              {name: 'Choggu', lat: 9.4202, lng: -0.8698},
            ],
          },
          {
            name: 'Sagnarigu / Yendi / Savelugu',
            communities: [
              {name: 'Sagnarigu', lat: 9.4392, lng: -0.8804},
              {name: 'Yendi', lat: 9.4427, lng: -0.0099},
              {name: 'Savelugu', lat: 9.6244, lng: -0.8254},
              {name: 'Bimbilla', lat: 8.8548, lng: 0.0628},
              {name: 'Gushegu', lat: 9.9182, lng: -0.2194},
            ],
          },
        ],
      },
      {
        name: 'Savannah Region',
        districts: [
          {
            name: 'West Gonja / East Gonja / Bole',
            communities: [
              {name: 'Damongo', lat: 9.0842, lng: -1.8188},
              {name: 'Salaga', lat: 8.5508, lng: -0.5186},
              {name: 'Bole', lat: 9.0338, lng: -2.4824},
              {name: 'Buipe', lat: 8.7704, lng: -1.4918},
              {name: 'Sawla', lat: 9.2778, lng: -2.4114},
            ],
          },
        ],
      },
      {
        name: 'North East Region',
        districts: [
          {
            name: 'East Mamprusi / West Mamprusi',
            communities: [
              {name: 'Nalerigu', lat: 10.5284, lng: -0.3698},
              {name: 'Gambaga', lat: 10.5318, lng: -0.4368},
              {name: 'Walewale', lat: 10.3514, lng: -0.8002},
              {name: 'Bunkpurugu', lat: 10.5188, lng: 0.0978},
            ],
          },
        ],
      },
      {
        name: 'Upper East Region',
        districts: [
          {
            name: 'Bolgatanga Municipal',
            communities: [
              {name: 'Bolgatanga', lat: 10.7856, lng: -0.8514},
              {name: 'Zuarungu', lat: 10.7932, lng: -0.8004},
              {name: 'Sumbrungu', lat: 10.8214, lng: -0.9094},
            ],
          },
          {
            name: 'Kassena-Nankana / Bawku / Bongo',
            communities: [
              {name: 'Navrongo', lat: 10.8956, lng: -1.0921},
              {name: 'Paga', lat: 10.9924, lng: -1.1132},
              {name: 'Bawku', lat: 11.0616, lng: -0.2417},
              {name: 'Bongo', lat: 10.9078, lng: -0.8084},
            ],
          },
        ],
      },
      {
        name: 'Upper West Region',
        districts: [
          {
            name: 'Wa Municipal',
            communities: [
              {name: 'Wa', lat: 10.0601, lng: -2.5099},
              {name: 'Kambali', lat: 10.0548, lng: -2.5214},
              {name: 'Bamahu', lat: 10.0172, lng: -2.5064},
            ],
          },
          {
            name: 'Lawra / Jirapa / Nandom / Tumu',
            communities: [
              {name: 'Lawra', lat: 10.6352, lng: -2.8938},
              {name: 'Jirapa', lat: 10.5338, lng: -2.7002},
              {name: 'Nandom', lat: 10.8548, lng: -2.7574},
              {name: 'Tumu', lat: 10.8758, lng: -1.9768},
            ],
          },
        ],
      },
      {
        name: 'Bono Region',
        districts: [
          {
            name: 'Sunyani Municipal / West',
            communities: [
              {name: 'Sunyani', lat: 7.3349, lng: -2.3123},
              {name: 'Abesim', lat: 7.3084, lng: -2.2882},
              {name: 'Fiapre', lat: 7.3502, lng: -2.3534},
              {name: 'Odumase (Bono)', lat: 7.3724, lng: -2.3148},
            ],
          },
          {
            name: 'Berekum / Dormaa / Wenchi',
            communities: [
              {name: 'Berekum', lat: 7.4534, lng: -2.584},
              {name: 'Dormaa Ahenkro', lat: 7.2775, lng: -2.8783},
              {name: 'Wenchi', lat: 7.7392, lng: -2.1046},
            ],
          },
        ],
      },
      {
        name: 'Bono East Region',
        districts: [
          {
            name: 'Techiman / Kintampo / Nkoranza / Atebubu',
            communities: [
              {name: 'Techiman', lat: 7.5831, lng: -1.9394},
              {name: 'Tuobodom', lat: 7.6484, lng: -1.8942},
              {name: 'Kintampo', lat: 8.0563, lng: -1.7306},
              {name: 'Nkoranza', lat: 7.5612, lng: -1.7034},
              {name: 'Atebubu', lat: 7.7528, lng: -0.9854},
            ],
          },
        ],
      },
      {
        name: 'Ahafo Region',
        districts: [
          {
            name: 'Asunafo / Asutifi / Tano',
            communities: [
              {name: 'Goaso', lat: 6.8036, lng: -2.5172},
              {name: 'Mim', lat: 6.8974, lng: -2.5628},
              {name: 'Kenyasi', lat: 6.9824, lng: -2.3886},
              {name: 'Bechem', lat: 7.0904, lng: -2.0252},
              {name: 'Duayaw Nkwanta', lat: 7.1714, lng: -2.0994},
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
          {
            name: 'Eti-Osa / Lagos Island',
            communities: [
              {name: 'Lekki', lat: 6.4698, lng: 3.5852},
              {name: 'Victoria Island', lat: 6.4281, lng: 3.4219},
              {name: 'Ikoyi', lat: 6.4549, lng: 3.4346},
              {name: 'Yaba', lat: 6.5095, lng: 3.3711},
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
              {name: 'Maitama', lat: 9.0882, lng: 7.4934},
              {name: 'Gwarinpa', lat: 9.1088, lng: 7.4042},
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
              {name: 'Mokola', lat: 7.4036, lng: 3.8914},
            ],
          },
        ],
      },
      {
        name: 'Rivers State',
        districts: [
          {
            name: 'Port Harcourt',
            communities: [
              {name: 'GRA Phase 2', lat: 4.8242, lng: 6.9964},
              {name: 'D-Line', lat: 4.8032, lng: 7.0012},
              {name: 'Rumuokoro', lat: 4.8684, lng: 6.9968},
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
              {name: 'Chorlton', lat: 53.4418, lng: -2.2738},
              {name: 'Fallowfield', lat: 53.4438, lng: -2.2194},
            ],
          },
          {
            name: 'Salford / Trafford',
            communities: [
              {name: 'Salford Quays', lat: 53.4719, lng: -2.2886},
              {name: 'Altrincham', lat: 53.3875, lng: -2.3485},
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
              {name: 'Hampstead', lat: 51.5559, lng: -0.1782},
            ],
          },
          {
            name: 'Lambeth / Southwark / Hackney',
            communities: [
              {name: 'Brixton', lat: 51.4613, lng: -0.1156},
              {name: 'Peckham', lat: 51.4742, lng: -0.0692},
              {name: 'Dalston', lat: 51.5461, lng: -0.0752},
              {name: 'Stratford', lat: 51.5416, lng: -0.0033},
            ],
          },
        ],
      },
      {
        name: 'West Midlands',
        districts: [
          {
            name: 'Birmingham',
            communities: [
              {name: 'Birmingham City Centre', lat: 52.4862, lng: -1.8904},
              {name: 'Edgbaston', lat: 52.4562, lng: -1.9258},
              {name: 'Moseley', lat: 52.4464, lng: -1.8842},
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
              {name: 'Parklands', lat: -1.2614, lng: 36.8172},
            ],
          },
          {
            name: 'Langata / Kasarani / Embakasi',
            communities: [
              {name: 'Karen', lat: -1.3192, lng: 36.7068},
              {name: 'Kasarani', lat: -1.2214, lng: 36.8968},
              {name: 'Embakasi', lat: -1.3218, lng: 36.8994},
            ],
          },
        ],
      },
      {
        name: 'Mombasa County',
        districts: [
          {
            name: 'Mvita / Nyali',
            communities: [
              {name: 'Mombasa Island', lat: -4.0435, lng: 39.6682},
              {name: 'Nyali', lat: -4.0274, lng: 39.7134},
            ],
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
              {name: 'Sea Point', lat: -33.9168, lng: 18.3878},
              {name: 'Mitchells Plain', lat: -34.0488, lng: 18.6172},
            ],
          },
        ],
      },
      {
        name: 'Gauteng',
        districts: [
          {
            name: 'City of Johannesburg',
            communities: [
              {name: 'Sandton', lat: -26.1076, lng: 28.0567},
              {name: 'Soweto', lat: -26.2485, lng: 27.854},
              {name: 'Rosebank', lat: -26.1467, lng: 28.0416},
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
            name: 'Kings County / New York County',
            communities: [
              {name: 'Brooklyn', lat: 40.6782, lng: -73.9442},
              {name: 'Manhattan', lat: 40.7831, lng: -73.9712},
              {name: 'Queens', lat: 40.7282, lng: -73.7949},
            ],
          },
        ],
      },
      {
        name: 'Illinois',
        districts: [
          {
            name: 'Cook County',
            communities: [
              {name: 'Chicago', lat: 41.8781, lng: -87.6298},
              {name: 'Evanston', lat: 42.0451, lng: -87.6877},
            ],
          },
        ],
      },
      {
        name: 'California',
        districts: [
          {
            name: 'Los Angeles County',
            communities: [
              {name: 'Downtown Los Angeles', lat: 34.0522, lng: -118.2437},
              {name: 'Santa Monica', lat: 34.0195, lng: -118.4912},
            ],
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
            name: 'Toronto / Ottawa',
            communities: [
              {name: 'Downtown Toronto', lat: 43.6532, lng: -79.3832},
              {name: 'Scarborough', lat: 43.7764, lng: -79.2318},
              {name: 'North York', lat: 43.7615, lng: -79.4111},
              {name: 'Ottawa', lat: 45.4215, lng: -75.6972},
            ],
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
            communities: [
              {name: 'Indiranagar', lat: 12.9784, lng: 77.6408},
              {name: 'Koramangala', lat: 12.9352, lng: 77.6245},
              {name: 'Whitefield', lat: 12.9698, lng: 77.75},
            ],
          },
        ],
      },
      {
        name: 'Maharashtra',
        districts: [
          {
            name: 'Mumbai Suburban',
            communities: [
              {name: 'Bandra', lat: 19.0596, lng: 72.8295},
              {name: 'Andheri', lat: 19.1136, lng: 72.8697},
            ],
          },
        ],
      },
    ],
  },
];

export function getCommunitiesForRegion(
  countryName: string,
  regionName: string,
): RegionCommunityOption[] {
  const c = INTERNATIONAL_LOCATIONS.find(
    (item) => item.name.toLowerCase() === countryName.trim().toLowerCase(),
  );
  if (!c) return [];

  const reg = c.regions.find(
    (item) => item.name.toLowerCase() === regionName.trim().toLowerCase(),
  );
  if (!reg) return [];

  const out: RegionCommunityOption[] = [];
  const seen = new Set<string>();
  for (const dist of reg.districts) {
    for (const cm of dist.communities) {
      const key = `${cm.name.toLowerCase()}::${dist.name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        name: cm.name,
        district: dist.name,
        lat: cm.lat,
        lng: cm.lng,
      });
    }
  }
  return out;
}

export function findCountryMeta(countryName: string): WorldCountryMeta | null {
  const normalized = countryName.trim().toLowerCase();
  if (!normalized) return null;

  const detailed = INTERNATIONAL_LOCATIONS.find(
    (item) => item.name.toLowerCase() === normalized,
  );
  if (detailed) {
    return {
      name: detailed.name,
      dialCode: detailed.dialCode,
      center: detailed.center,
    };
  }

  return WORLD_COUNTRIES.find((item) => item.name.toLowerCase() === normalized) || null;
}

export function findCommunityCoords(
  countryName: string,
  regionName: string,
  districtName: string,
  communityName: string,
  exactOnly = false,
): {lat: number; lng: number} | null {
  const c = INTERNATIONAL_LOCATIONS.find(
    (item) => item.name.toLowerCase() === countryName.trim().toLowerCase(),
  );
  if (!c) {
    if (exactOnly) return null;
    const worldMatch = findCountryMeta(countryName);
    return worldMatch ? {lat: worldMatch.center[0], lng: worldMatch.center[1]} : null;
  }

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

  return exactOnly ? null : {lat: c.center[0], lng: c.center[1]};
}
