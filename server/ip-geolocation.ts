interface IPGeolocationResult {
  success: boolean;
  country?: string;
  countryCode?: string;
  region?: string;
  regionName?: string;
  city?: string;
  zip?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
  isp?: string;
  org?: string;
  as?: string;
}

export async function getIPGeolocation(ipAddress: string): Promise<IPGeolocationResult> {
  if (!ipAddress || ipAddress === 'unknown' || ipAddress === '127.0.0.1' || ipAddress === '::1') {
    return { success: false };
  }

  const cleanIP = ipAddress.split(',')[0].trim();
  
  // Skip private/loopback addresses (RFC1918)
  if (cleanIP.startsWith('10.') || cleanIP.startsWith('192.168.')) {
    return { success: false };
  }
  
  // Check 172.16.0.0 - 172.31.255.255 (private range) but allow other 172.* addresses
  if (cleanIP.startsWith('172.')) {
    const secondOctet = parseInt(cleanIP.split('.')[1], 10);
    if (secondOctet >= 16 && secondOctet <= 31) {
      return { success: false };
    }
  }

  try {
    const response = await fetch(`http://ip-api.com/json/${cleanIP}?fields=status,message,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as`, {
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) {
      console.error(`IP-API returned status ${response.status}`);
      return { success: false };
    }

    const data = await response.json();

    if (data.status === 'fail') {
      console.error(`IP-API lookup failed for ${cleanIP}: ${data.message}`);
      return { success: false };
    }

    return {
      success: true,
      country: data.country,
      countryCode: data.countryCode,
      region: data.region,
      regionName: data.regionName,
      city: data.city,
      zip: data.zip,
      lat: data.lat,
      lon: data.lon,
      timezone: data.timezone,
      isp: data.isp,
      org: data.org,
      as: data.as
    };
  } catch (error) {
    console.error(`IP geolocation lookup failed for ${cleanIP}:`, error);
    return { success: false };
  }
}

export function formatLocation(geo: IPGeolocationResult): string {
  if (!geo.success) return 'Unknown';
  
  const parts: string[] = [];
  if (geo.city) parts.push(geo.city);
  if (geo.regionName) parts.push(geo.regionName);
  if (geo.country) parts.push(geo.country);
  
  return parts.length > 0 ? parts.join(', ') : 'Unknown';
}
