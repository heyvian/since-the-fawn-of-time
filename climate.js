// Environment and Climate Change Canada hourly observations, Calgary Intl A
// (station 50430), Jan–Dec 2025. Monthly mean temperature, mean wind speed,
// and modal 22.5-degree wind-from sector of non-calm readings.
export const climateSource = 'https://climate.weather.gc.ca/climate_data/hourly_data_e.html?StationID=50430&Year=2025&Month=1&Day=1&timeframe=1';
const weather = [
  [-3.9, 15.5, 8], [-11.5, 13.3, 8], [0.1, 13.3, 8], [6.2, 14.7, 8],
  [12.8, 15.2, 8], [15.3, 14.3, 0], [16.5, 14.6, 0], [17.8, 11.4, 8],
  [16.3, 11.3, 8], [6.8, 14.2, 8], [0.1, 11.1, 8], [-8.0, 14.5, 8],
];
export const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const compass = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const radians = Math.PI / 180;
export const climateDefaults = { month: 6, hour: 13, north: 0, shade: 0, glazing: 0, wind: 0, porosity: 40, enclosure: 0, sunRoute: 0, windRoute: 0, shadows: false };
export const climateControls = [
  ['hour', 'Solar study hour (MST)', 6, 21, ':00'],
  ['north', 'North rotation', -180, 180, '°'],
  ['shade', 'Solar canopy projection', 0, 100, '%'],
  ['glazing', 'Window shade depth', 0, 100, '%'],
  ['wind', 'Windbreak coverage', 0, 100, '%'],
  ['porosity', 'Wind screen openness', 10, 85, '%'],
  ['sunRoute', 'Path sun preference', -100, 100, '%'],
  ['windRoute', 'Path leeward preference', -100, 100, '%'],
  ['enclosure', 'Cold-weather enclosure', 0, 100, '%'],
];

export function climateAt(settings) {
  const month = settings.month;
  const [temperature, windSpeed, windSector] = weather[month];
  const day = (Date.UTC(2025, month, 15) - Date.UTC(2025, 0, 1)) / 86400000 + 1;
  // NOAA-style equation of time and declination on the 15th of the selected month.
  const gamma = 2 * Math.PI / 365 * (day - 1 + (settings.hour - 12) / 24);
  const equation = 229.18 * (.000075 + .001868 * Math.cos(gamma) - .032077 * Math.sin(gamma)
    - .014615 * Math.cos(2 * gamma) - .040849 * Math.sin(2 * gamma));
  const declination = .006918 - .399912 * Math.cos(gamma) + .070257 * Math.sin(gamma)
    - .006758 * Math.cos(2 * gamma) + .000907 * Math.sin(2 * gamma) - .002697 * Math.cos(3 * gamma) + .00148 * Math.sin(3 * gamma);
  const latitude = 51.046 * radians;
  const longitude = -114.100;
  const angle = (settings.hour * 15 + equation / 4 + longitude - 15 * -7 - 180) * radians;
  const east = -Math.cos(declination) * Math.sin(angle);
  const north = Math.sin(declination) * Math.cos(latitude) - Math.cos(declination) * Math.cos(angle) * Math.sin(latitude);
  const up = Math.sin(declination) * Math.sin(latitude) + Math.cos(declination) * Math.cos(angle) * Math.cos(latitude);
  const sunAzimuth = Math.atan2(east, north);
  const modelAzimuth = sunAzimuth + settings.north * radians;
  const horizontal = Math.hypot(east, north);
  const windFrom = windSector * Math.PI / 8 + settings.north * radians;
  return {
    temperature, windSpeed, windLabel: compass[windSector], altitude: Math.asin(up) / radians,
    bearing: (sunAzimuth / radians + 360) % 360,
    sun: [Math.sin(modelAzimuth) * horizontal, up, -Math.cos(modelAzimuth) * horizontal],
    wind: [Math.sin(windFrom), 0, -Math.cos(windFrom)],
  };
}
