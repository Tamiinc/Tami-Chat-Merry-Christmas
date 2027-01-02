// Auto-generated authoritative TamiOS 27.2 regional rollout & Beta dataset
export interface CountryRolloutEntry {
  iso: string;
  name: string;
  dialCode: string;
  regionCode: string;
  month: 1 | 2 | 3 | 4;
  betaEnabled: boolean;
  betaLabel?: string;
  officialLabel?: string;
}

export interface RolloutRegionConfig {
  version: string;
  countries: CountryRolloutEntry[];
  betaUnavailableMessage: string;
  betaCountries: string[];
}

export const TAMI_REGION_CONFIG: RolloutRegionConfig = {
  "version": "27.2",
  "countries": [
    {
      "iso": "VN",
      "name": "Việt Nam",
      "dialCode": "+84",
      "regionCode": "C01",
      "month": 1,
      "betaLabel": "Tami Beta 27.2 C00",
      "betaEnabled": true,
      "officialLabel": "Tami 27.2 C01"
    },
    {
      "iso": "CN",
      "name": "Trung Quốc",
      "dialCode": "+86",
      "regionCode": "C01",
      "month": 1,
      "betaLabel": "Tami Beta 27.2 C00",
      "betaEnabled": true,
      "officialLabel": "Tami 27.2 C01"
    },
    {
      "iso": "US",
      "name": "Hoa Kỳ",
      "dialCode": "+1",
      "regionCode": "C01",
      "month": 1,
      "betaLabel": "Tami Beta 27.2 C00",
      "betaEnabled": true,
      "officialLabel": "Tami 27.2 C01"
    },
    {
      "iso": "TH",
      "name": "Thái Lan",
      "dialCode": "+66",
      "regionCode": "C02",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "LA",
      "name": "Lào",
      "dialCode": "+856",
      "regionCode": "C03",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "KH",
      "name": "Campuchia",
      "dialCode": "+855",
      "regionCode": "C04",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "MM",
      "name": "Myanmar (Miến Điện)",
      "dialCode": "+95",
      "regionCode": "C05",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "MY",
      "name": "Malaysia",
      "dialCode": "+60",
      "regionCode": "C06",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "SG",
      "name": "Singapore",
      "dialCode": "+65",
      "regionCode": "C07",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "ID",
      "name": "Indonesia",
      "dialCode": "+62",
      "regionCode": "C08",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "PH",
      "name": "Philippines",
      "dialCode": "+63",
      "regionCode": "C09",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "BN",
      "name": "Brunei",
      "dialCode": "+673",
      "regionCode": "C10",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "TL",
      "name": "Timor-Leste",
      "dialCode": "+670",
      "regionCode": "C11",
      "month": 2,
      "betaEnabled": false
    },
    {
      "iso": "AE",
      "name": "Các Tiểu Vương quốc Ả Rập Thống nhất",
      "dialCode": "+971",
      "regionCode": "C12",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "SA",
      "name": "Ả Rập Xê-út",
      "dialCode": "+966",
      "regionCode": "C13",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "QA",
      "name": "Qatar",
      "dialCode": "+974",
      "regionCode": "C14",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "KW",
      "name": "Kuwait",
      "dialCode": "+965",
      "regionCode": "C15",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "BH",
      "name": "Bahrain",
      "dialCode": "+973",
      "regionCode": "C16",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "OM",
      "name": "Oman",
      "dialCode": "+968",
      "regionCode": "C17",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "YE",
      "name": "Yemen",
      "dialCode": "+967",
      "regionCode": "C18",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "IQ",
      "name": "Iraq",
      "dialCode": "+964",
      "regionCode": "C19",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "IR",
      "name": "Iran",
      "dialCode": "+98",
      "regionCode": "C20",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "JO",
      "name": "Jordan",
      "dialCode": "+962",
      "regionCode": "C21",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "LB",
      "name": "Li-băng",
      "dialCode": "+961",
      "regionCode": "C22",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "SY",
      "name": "Syria",
      "dialCode": "+963",
      "regionCode": "C23",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "IL",
      "name": "Israel",
      "dialCode": "+972",
      "regionCode": "C24",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "PS",
      "name": "Lãnh thổ Palestine",
      "dialCode": "+970",
      "regionCode": "C25",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "TR",
      "name": "Thổ Nhĩ Kỳ",
      "dialCode": "+90",
      "regionCode": "C26",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "CY",
      "name": "Síp",
      "dialCode": "+357",
      "regionCode": "C27",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "AM",
      "name": "Armenia",
      "dialCode": "+374",
      "regionCode": "C28",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "AZ",
      "name": "Azerbaijan",
      "dialCode": "+994",
      "regionCode": "C29",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "GE",
      "name": "Georgia",
      "dialCode": "+995",
      "regionCode": "C30",
      "month": 3,
      "betaEnabled": false
    },
    {
      "iso": "AD",
      "name": "Andorra",
      "dialCode": "+376",
      "regionCode": "C31",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AF",
      "name": "Afghanistan",
      "dialCode": "+93",
      "regionCode": "C32",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AG",
      "name": "Antigua và Barbuda",
      "dialCode": "+1",
      "regionCode": "C33",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AI",
      "name": "Anguilla",
      "dialCode": "+1",
      "regionCode": "C34",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AL",
      "name": "Albania",
      "dialCode": "+355",
      "regionCode": "C35",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AO",
      "name": "Angola",
      "dialCode": "+244",
      "regionCode": "C36",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AR",
      "name": "Argentina",
      "dialCode": "+54",
      "regionCode": "C37",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AS",
      "name": "Samoa thuộc Mỹ",
      "dialCode": "+1",
      "regionCode": "C38",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AT",
      "name": "Áo",
      "dialCode": "+43",
      "regionCode": "C39",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AU",
      "name": "Australia",
      "dialCode": "+61",
      "regionCode": "C40",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AW",
      "name": "Aruba",
      "dialCode": "+297",
      "regionCode": "C41",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "AX",
      "name": "Quần đảo Åland",
      "dialCode": "+358",
      "regionCode": "C42",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BA",
      "name": "Bosnia và Herzegovina",
      "dialCode": "+387",
      "regionCode": "C43",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BB",
      "name": "Barbados",
      "dialCode": "+1",
      "regionCode": "C44",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BD",
      "name": "Bangladesh",
      "dialCode": "+880",
      "regionCode": "C45",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BE",
      "name": "Bỉ",
      "dialCode": "+32",
      "regionCode": "C46",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BF",
      "name": "Burkina Faso",
      "dialCode": "+226",
      "regionCode": "C47",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BG",
      "name": "Bulgaria",
      "dialCode": "+359",
      "regionCode": "C48",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BI",
      "name": "Burundi",
      "dialCode": "+257",
      "regionCode": "C49",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BJ",
      "name": "Benin",
      "dialCode": "+229",
      "regionCode": "C50",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BL",
      "name": "St. Barthélemy",
      "dialCode": "+590",
      "regionCode": "C51",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BM",
      "name": "Bermuda",
      "dialCode": "+1",
      "regionCode": "C52",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BO",
      "name": "Bolivia",
      "dialCode": "+591",
      "regionCode": "C53",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BQ",
      "name": "Ca-ri-bê Hà Lan",
      "dialCode": "+599",
      "regionCode": "C54",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BR",
      "name": "Brazil",
      "dialCode": "+55",
      "regionCode": "C55",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BS",
      "name": "Bahamas",
      "dialCode": "+1",
      "regionCode": "C56",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BT",
      "name": "Bhutan",
      "dialCode": "+975",
      "regionCode": "C57",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BW",
      "name": "Botswana",
      "dialCode": "+267",
      "regionCode": "C58",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BY",
      "name": "Belarus",
      "dialCode": "+375",
      "regionCode": "C59",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "BZ",
      "name": "Belize",
      "dialCode": "+501",
      "regionCode": "C60",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CA",
      "name": "Canada",
      "dialCode": "+1",
      "regionCode": "C61",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CC",
      "name": "Quần đảo Cocos (Keeling)",
      "dialCode": "+61",
      "regionCode": "C62",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CD",
      "name": "Congo - Kinshasa",
      "dialCode": "+243",
      "regionCode": "C63",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CF",
      "name": "Cộng hòa Trung Phi",
      "dialCode": "+236",
      "regionCode": "C64",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CG",
      "name": "Congo - Brazzaville",
      "dialCode": "+242",
      "regionCode": "C65",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CH",
      "name": "Thụy Sĩ",
      "dialCode": "+41",
      "regionCode": "C66",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CI",
      "name": "Côte d’Ivoire",
      "dialCode": "+225",
      "regionCode": "C67",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CK",
      "name": "Quần đảo Cook",
      "dialCode": "+682",
      "regionCode": "C68",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CL",
      "name": "Chile",
      "dialCode": "+56",
      "regionCode": "C69",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CM",
      "name": "Cameroon",
      "dialCode": "+237",
      "regionCode": "C70",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CO",
      "name": "Colombia",
      "dialCode": "+57",
      "regionCode": "C71",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CR",
      "name": "Costa Rica",
      "dialCode": "+506",
      "regionCode": "C72",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CU",
      "name": "Cuba",
      "dialCode": "+53",
      "regionCode": "C73",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CV",
      "name": "Cape Verde",
      "dialCode": "+238",
      "regionCode": "C74",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CW",
      "name": "Curaçao",
      "dialCode": "+599",
      "regionCode": "C75",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CX",
      "name": "Đảo Giáng Sinh",
      "dialCode": "+61",
      "regionCode": "C76",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "CZ",
      "name": "Séc",
      "dialCode": "+420",
      "regionCode": "C77",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "DE",
      "name": "Đức",
      "dialCode": "+49",
      "regionCode": "C78",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "DJ",
      "name": "Djibouti",
      "dialCode": "+253",
      "regionCode": "C79",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "DK",
      "name": "Đan Mạch",
      "dialCode": "+45",
      "regionCode": "C80",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "DM",
      "name": "Dominica",
      "dialCode": "+1",
      "regionCode": "C81",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "DO",
      "name": "Cộng hòa Dominica",
      "dialCode": "+1",
      "regionCode": "C82",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "DZ",
      "name": "Algeria",
      "dialCode": "+213",
      "regionCode": "C83",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "EC",
      "name": "Ecuador",
      "dialCode": "+593",
      "regionCode": "C84",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "EE",
      "name": "Estonia",
      "dialCode": "+372",
      "regionCode": "C85",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "EG",
      "name": "Ai Cập",
      "dialCode": "+20",
      "regionCode": "C86",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "EH",
      "name": "Tây Sahara",
      "dialCode": "+212",
      "regionCode": "C87",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ER",
      "name": "Eritrea",
      "dialCode": "+291",
      "regionCode": "C88",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ES",
      "name": "Tây Ban Nha",
      "dialCode": "+34",
      "regionCode": "C89",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ET",
      "name": "Ethiopia",
      "dialCode": "+251",
      "regionCode": "C90",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "FI",
      "name": "Phần Lan",
      "dialCode": "+358",
      "regionCode": "C91",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "FJ",
      "name": "Fiji",
      "dialCode": "+679",
      "regionCode": "C92",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "FK",
      "name": "Quần đảo Falkland",
      "dialCode": "+500",
      "regionCode": "C93",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "FM",
      "name": "Micronesia",
      "dialCode": "+691",
      "regionCode": "C94",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "FO",
      "name": "Quần đảo Faroe",
      "dialCode": "+298",
      "regionCode": "C95",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "FR",
      "name": "Pháp",
      "dialCode": "+33",
      "regionCode": "C96",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GA",
      "name": "Gabon",
      "dialCode": "+241",
      "regionCode": "C97",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GB",
      "name": "Vương quốc Anh",
      "dialCode": "+44",
      "regionCode": "C98",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GD",
      "name": "Grenada",
      "dialCode": "+1",
      "regionCode": "C99",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GF",
      "name": "Guiana thuộc Pháp",
      "dialCode": "+594",
      "regionCode": "C100",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GG",
      "name": "Guernsey",
      "dialCode": "+44",
      "regionCode": "C101",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GH",
      "name": "Ghana",
      "dialCode": "+233",
      "regionCode": "C102",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GI",
      "name": "Gibraltar",
      "dialCode": "+350",
      "regionCode": "C103",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GL",
      "name": "Greenland",
      "dialCode": "+299",
      "regionCode": "C104",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GM",
      "name": "Gambia",
      "dialCode": "+220",
      "regionCode": "C105",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GN",
      "name": "Guinea",
      "dialCode": "+224",
      "regionCode": "C106",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GP",
      "name": "Guadeloupe",
      "dialCode": "+590",
      "regionCode": "C107",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GQ",
      "name": "Guinea Xích Đạo",
      "dialCode": "+240",
      "regionCode": "C108",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GR",
      "name": "Hy Lạp",
      "dialCode": "+30",
      "regionCode": "C109",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GT",
      "name": "Guatemala",
      "dialCode": "+502",
      "regionCode": "C110",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GU",
      "name": "Guam",
      "dialCode": "+1",
      "regionCode": "C111",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GW",
      "name": "Guinea-Bissau",
      "dialCode": "+245",
      "regionCode": "C112",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "GY",
      "name": "Guyana",
      "dialCode": "+592",
      "regionCode": "C113",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "HK",
      "name": "Đặc khu Hành chính Hồng Kông, Trung Quốc",
      "dialCode": "+852",
      "regionCode": "C114",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "HN",
      "name": "Honduras",
      "dialCode": "+504",
      "regionCode": "C115",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "HR",
      "name": "Croatia",
      "dialCode": "+385",
      "regionCode": "C116",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "HT",
      "name": "Haiti",
      "dialCode": "+509",
      "regionCode": "C117",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "HU",
      "name": "Hungary",
      "dialCode": "+36",
      "regionCode": "C118",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "IE",
      "name": "Ireland",
      "dialCode": "+353",
      "regionCode": "C119",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "IM",
      "name": "Đảo Man",
      "dialCode": "+44",
      "regionCode": "C120",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "IN",
      "name": "Ấn Độ",
      "dialCode": "+91",
      "regionCode": "C121",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "IO",
      "name": "Lãnh thổ Ấn Độ Dương thuộc Anh",
      "dialCode": "+246",
      "regionCode": "C122",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "IS",
      "name": "Iceland",
      "dialCode": "+354",
      "regionCode": "C123",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "IT",
      "name": "Italy",
      "dialCode": "+39",
      "regionCode": "C124",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "JE",
      "name": "Jersey",
      "dialCode": "+44",
      "regionCode": "C125",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "JM",
      "name": "Jamaica",
      "dialCode": "+1",
      "regionCode": "C126",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "JP",
      "name": "Nhật Bản",
      "dialCode": "+81",
      "regionCode": "C127",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KE",
      "name": "Kenya",
      "dialCode": "+254",
      "regionCode": "C128",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KG",
      "name": "Kyrgyzstan",
      "dialCode": "+996",
      "regionCode": "C129",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KI",
      "name": "Kiribati",
      "dialCode": "+686",
      "regionCode": "C130",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KM",
      "name": "Comoros",
      "dialCode": "+269",
      "regionCode": "C131",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KN",
      "name": "St. Kitts và Nevis",
      "dialCode": "+1",
      "regionCode": "C132",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KP",
      "name": "Triều Tiên",
      "dialCode": "+850",
      "regionCode": "C133",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KR",
      "name": "Hàn Quốc",
      "dialCode": "+82",
      "regionCode": "C134",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KY",
      "name": "Quần đảo Cayman",
      "dialCode": "+1",
      "regionCode": "C135",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "KZ",
      "name": "Kazakhstan",
      "dialCode": "+7",
      "regionCode": "C136",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LC",
      "name": "St. Lucia",
      "dialCode": "+1",
      "regionCode": "C137",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LI",
      "name": "Liechtenstein",
      "dialCode": "+423",
      "regionCode": "C138",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LK",
      "name": "Sri Lanka",
      "dialCode": "+94",
      "regionCode": "C139",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LR",
      "name": "Liberia",
      "dialCode": "+231",
      "regionCode": "C140",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LS",
      "name": "Lesotho",
      "dialCode": "+266",
      "regionCode": "C141",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LT",
      "name": "Litva",
      "dialCode": "+370",
      "regionCode": "C142",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LU",
      "name": "Luxembourg",
      "dialCode": "+352",
      "regionCode": "C143",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LV",
      "name": "Latvia",
      "dialCode": "+371",
      "regionCode": "C144",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "LY",
      "name": "Libya",
      "dialCode": "+218",
      "regionCode": "C145",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MA",
      "name": "Ma-rốc",
      "dialCode": "+212",
      "regionCode": "C146",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MC",
      "name": "Monaco",
      "dialCode": "+377",
      "regionCode": "C147",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MD",
      "name": "Moldova",
      "dialCode": "+373",
      "regionCode": "C148",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ME",
      "name": "Montenegro",
      "dialCode": "+382",
      "regionCode": "C149",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MF",
      "name": "St. Martin",
      "dialCode": "+590",
      "regionCode": "C150",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MG",
      "name": "Madagascar",
      "dialCode": "+261",
      "regionCode": "C151",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MH",
      "name": "Quần đảo Marshall",
      "dialCode": "+692",
      "regionCode": "C152",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MK",
      "name": "Bắc Macedonia",
      "dialCode": "+389",
      "regionCode": "C153",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ML",
      "name": "Mali",
      "dialCode": "+223",
      "regionCode": "C154",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MN",
      "name": "Mông Cổ",
      "dialCode": "+976",
      "regionCode": "C155",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MO",
      "name": "Đặc khu Hành chính Macao, Trung Quốc",
      "dialCode": "+853",
      "regionCode": "C156",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MP",
      "name": "Quần đảo Bắc Mariana",
      "dialCode": "+1",
      "regionCode": "C157",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MQ",
      "name": "Martinique",
      "dialCode": "+596",
      "regionCode": "C158",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MR",
      "name": "Mauritania",
      "dialCode": "+222",
      "regionCode": "C159",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MS",
      "name": "Montserrat",
      "dialCode": "+1",
      "regionCode": "C160",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MT",
      "name": "Malta",
      "dialCode": "+356",
      "regionCode": "C161",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MU",
      "name": "Mauritius",
      "dialCode": "+230",
      "regionCode": "C162",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MV",
      "name": "Maldives",
      "dialCode": "+960",
      "regionCode": "C163",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MW",
      "name": "Malawi",
      "dialCode": "+265",
      "regionCode": "C164",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MX",
      "name": "Mexico",
      "dialCode": "+52",
      "regionCode": "C165",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "MZ",
      "name": "Mozambique",
      "dialCode": "+258",
      "regionCode": "C166",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NA",
      "name": "Namibia",
      "dialCode": "+264",
      "regionCode": "C167",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NC",
      "name": "New Caledonia",
      "dialCode": "+687",
      "regionCode": "C168",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NE",
      "name": "Niger",
      "dialCode": "+227",
      "regionCode": "C169",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NF",
      "name": "Đảo Norfolk",
      "dialCode": "+672",
      "regionCode": "C170",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NG",
      "name": "Nigeria",
      "dialCode": "+234",
      "regionCode": "C171",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NI",
      "name": "Nicaragua",
      "dialCode": "+505",
      "regionCode": "C172",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NL",
      "name": "Hà Lan",
      "dialCode": "+31",
      "regionCode": "C173",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NO",
      "name": "Na Uy",
      "dialCode": "+47",
      "regionCode": "C174",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NP",
      "name": "Nepal",
      "dialCode": "+977",
      "regionCode": "C175",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NR",
      "name": "Nauru",
      "dialCode": "+674",
      "regionCode": "C176",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NU",
      "name": "Niue",
      "dialCode": "+683",
      "regionCode": "C177",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "NZ",
      "name": "New Zealand",
      "dialCode": "+64",
      "regionCode": "C178",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PA",
      "name": "Panama",
      "dialCode": "+507",
      "regionCode": "C179",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PE",
      "name": "Peru",
      "dialCode": "+51",
      "regionCode": "C180",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PF",
      "name": "Polynesia thuộc Pháp",
      "dialCode": "+689",
      "regionCode": "C181",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PG",
      "name": "Papua New Guinea",
      "dialCode": "+675",
      "regionCode": "C182",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PK",
      "name": "Pakistan",
      "dialCode": "+92",
      "regionCode": "C183",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PL",
      "name": "Ba Lan",
      "dialCode": "+48",
      "regionCode": "C184",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PM",
      "name": "Saint Pierre và Miquelon",
      "dialCode": "+508",
      "regionCode": "C185",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PR",
      "name": "Puerto Rico",
      "dialCode": "+1",
      "regionCode": "C186",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PT",
      "name": "Bồ Đào Nha",
      "dialCode": "+351",
      "regionCode": "C187",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PW",
      "name": "Palau",
      "dialCode": "+680",
      "regionCode": "C188",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "PY",
      "name": "Paraguay",
      "dialCode": "+595",
      "regionCode": "C189",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "RE",
      "name": "Réunion",
      "dialCode": "+262",
      "regionCode": "C190",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "RO",
      "name": "Romania",
      "dialCode": "+40",
      "regionCode": "C191",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "RS",
      "name": "Serbia",
      "dialCode": "+381",
      "regionCode": "C192",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "RU",
      "name": "Nga",
      "dialCode": "+7",
      "regionCode": "C193",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "RW",
      "name": "Rwanda",
      "dialCode": "+250",
      "regionCode": "C194",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SB",
      "name": "Quần đảo Solomon",
      "dialCode": "+677",
      "regionCode": "C195",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SC",
      "name": "Seychelles",
      "dialCode": "+248",
      "regionCode": "C196",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SD",
      "name": "Sudan",
      "dialCode": "+249",
      "regionCode": "C197",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SE",
      "name": "Thụy Điển",
      "dialCode": "+46",
      "regionCode": "C198",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SH",
      "name": "St. Helena",
      "dialCode": "+290",
      "regionCode": "C199",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SI",
      "name": "Slovenia",
      "dialCode": "+386",
      "regionCode": "C200",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SJ",
      "name": "Svalbard và Jan Mayen",
      "dialCode": "+47",
      "regionCode": "C201",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SK",
      "name": "Slovakia",
      "dialCode": "+421",
      "regionCode": "C202",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SL",
      "name": "Sierra Leone",
      "dialCode": "+232",
      "regionCode": "C203",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SM",
      "name": "San Marino",
      "dialCode": "+378",
      "regionCode": "C204",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SN",
      "name": "Senegal",
      "dialCode": "+221",
      "regionCode": "C205",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SO",
      "name": "Somalia",
      "dialCode": "+252",
      "regionCode": "C206",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SR",
      "name": "Suriname",
      "dialCode": "+597",
      "regionCode": "C207",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SS",
      "name": "Nam Sudan",
      "dialCode": "+211",
      "regionCode": "C208",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ST",
      "name": "São Tomé và Príncipe",
      "dialCode": "+239",
      "regionCode": "C209",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SV",
      "name": "El Salvador",
      "dialCode": "+503",
      "regionCode": "C210",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SX",
      "name": "Sint Maarten",
      "dialCode": "+1",
      "regionCode": "C211",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "SZ",
      "name": "Eswatini",
      "dialCode": "+268",
      "regionCode": "C212",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TC",
      "name": "Quần đảo Turks và Caicos",
      "dialCode": "+1",
      "regionCode": "C213",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TD",
      "name": "Chad",
      "dialCode": "+235",
      "regionCode": "C214",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TG",
      "name": "Togo",
      "dialCode": "+228",
      "regionCode": "C215",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TJ",
      "name": "Tajikistan",
      "dialCode": "+992",
      "regionCode": "C216",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TK",
      "name": "Tokelau",
      "dialCode": "+690",
      "regionCode": "C217",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TM",
      "name": "Turkmenistan",
      "dialCode": "+993",
      "regionCode": "C218",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TN",
      "name": "Tunisia",
      "dialCode": "+216",
      "regionCode": "C219",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TO",
      "name": "Tonga",
      "dialCode": "+676",
      "regionCode": "C220",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TT",
      "name": "Trinidad và Tobago",
      "dialCode": "+1",
      "regionCode": "C221",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TV",
      "name": "Tuvalu",
      "dialCode": "+688",
      "regionCode": "C222",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TW",
      "name": "Đài Loan",
      "dialCode": "+886",
      "regionCode": "C223",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "TZ",
      "name": "Tanzania",
      "dialCode": "+255",
      "regionCode": "C224",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "UA",
      "name": "Ukraina",
      "dialCode": "+380",
      "regionCode": "C225",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "UG",
      "name": "Uganda",
      "dialCode": "+256",
      "regionCode": "C226",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "UY",
      "name": "Uruguay",
      "dialCode": "+598",
      "regionCode": "C227",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "UZ",
      "name": "Uzbekistan",
      "dialCode": "+998",
      "regionCode": "C228",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "VA",
      "name": "Thành Vatican",
      "dialCode": "+39",
      "regionCode": "C229",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "VC",
      "name": "St. Vincent và Grenadines",
      "dialCode": "+1",
      "regionCode": "C230",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "VE",
      "name": "Venezuela",
      "dialCode": "+58",
      "regionCode": "C231",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "VG",
      "name": "Quần đảo Virgin thuộc Anh",
      "dialCode": "+1",
      "regionCode": "C232",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "VI",
      "name": "Quần đảo Virgin thuộc Hoa Kỳ",
      "dialCode": "+1",
      "regionCode": "C233",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "VU",
      "name": "Vanuatu",
      "dialCode": "+678",
      "regionCode": "C234",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "WF",
      "name": "Wallis và Futuna",
      "dialCode": "+681",
      "regionCode": "C235",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "WS",
      "name": "Samoa",
      "dialCode": "+685",
      "regionCode": "C236",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "YT",
      "name": "Mayotte",
      "dialCode": "+262",
      "regionCode": "C237",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ZA",
      "name": "Nam Phi",
      "dialCode": "+27",
      "regionCode": "C238",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ZM",
      "name": "Zambia",
      "dialCode": "+260",
      "regionCode": "C239",
      "month": 4,
      "betaEnabled": false
    },
    {
      "iso": "ZW",
      "name": "Zimbabwe",
      "dialCode": "+263",
      "regionCode": "C240",
      "month": 4,
      "betaEnabled": false
    }
  ],
  "betaUnavailableMessage": "Thử nghiệm này không hoạt động tại quốc gia của bạn.",
  "betaCountries": [
    "VN",
    "CN",
    "US"
  ]
};

const COUNTRY_BY_ISO = new Map<string, CountryRolloutEntry>(
  TAMI_REGION_CONFIG.countries.map((entry) => [entry.iso.toUpperCase(), entry])
);

const DEFAULT_VN_ENTRY: CountryRolloutEntry =
  COUNTRY_BY_ISO.get('VN') || TAMI_REGION_CONFIG.countries[0];

export function getCountryRolloutInfo(isoCode?: string | null): CountryRolloutEntry {
  const normalized = (isoCode || 'VN').trim().toUpperCase();
  return COUNTRY_BY_ISO.get(normalized) || DEFAULT_VN_ENTRY;
}

export function isBetaSupportedCountry(isoCode?: string | null): boolean {
  const entry = getCountryRolloutInfo(isoCode);
  return Boolean(entry.betaEnabled) && TAMI_REGION_CONFIG.betaCountries.includes(entry.iso.toUpperCase());
}

export function getCountryOfficialLabel(
  entry: CountryRolloutEntry,
  versionOverride?: string
): string {
  const ver = (versionOverride || TAMI_REGION_CONFIG.version || '27.2').trim();
  if (entry.officialLabel && ver === TAMI_REGION_CONFIG.version) {
    return entry.officialLabel;
  }
  return `Tami ${ver} ${entry.regionCode}`;
}

export function getCountryBetaLabel(
  entry: CountryRolloutEntry,
  versionOverride?: string
): string | null {
  if (!entry.betaEnabled) return null;
  const ver = (versionOverride || TAMI_REGION_CONFIG.version || '27.2').trim();
  if (entry.betaLabel && ver === TAMI_REGION_CONFIG.version) {
    return entry.betaLabel;
  }
  return `Tami Beta ${ver} C00`;
}
