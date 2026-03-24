interface GoogleAddressRequest {
  address1?: string;
  address2: string;
  city: string;
  state: string;
  zip5: string;
}

interface ValidatedAddress {
  address1?: string;
  address2: string;
  city: string;
  state: string;
  zip5: string;
  zip4?: string;
  isValid: boolean;
  errorMessage?: string;
  formattedAddress?: string;
  isResidential?: boolean;
  geocode?: {
    latitude: number;
    longitude: number;
  };
}

interface GoogleAddressComponent {
  componentName: {
    text: string;
    languageCode?: string;
  };
  componentType: string;
  confirmationLevel: string;
  inferred?: boolean;
}

interface GoogleValidationResponse {
  result: {
    verdict: {
      inputGranularity: string;
      validationGranularity: string;
      geocodeGranularity: string;
      addressComplete: boolean;
      hasInferredComponents?: boolean;
      possibleNextAction?: string;
    };
    address: {
      formattedAddress: string;
      postalAddress: {
        regionCode: string;
        languageCode?: string;
        postalCode: string;
        administrativeArea: string;
        locality: string;
        addressLines: string[];
      };
      addressComponents: GoogleAddressComponent[];
    };
    geocode?: {
      location: {
        latitude: number;
        longitude: number;
      };
      plusCode?: {
        globalCode: string;
      };
      bounds?: {
        low: { latitude: number; longitude: number };
        high: { latitude: number; longitude: number };
      };
      placeId?: string;
      placeTypes?: string[];
    };
    metadata?: {
      business?: boolean;
      residential?: boolean;
    };
    uspsData?: {
      standardizedAddress: {
        firstAddressLine: string;
        cityStateZipAddressLine: string;
        city: string;
        state: string;
        zipCode: string;
        zipCodeExtension?: string;
      };
      deliveryPointCode?: string;
      deliveryPointCheckDigit?: string;
      dpvConfirmation?: string;
      carrierRoute?: string;
      county?: string;
    };
  };
  responseId: string;
}

export class GoogleAddressValidator {
  private apiKey: string;
  private baseUrl = 'https://addressvalidation.googleapis.com/v1:validateAddress';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async validateAddress(address: GoogleAddressRequest): Promise<ValidatedAddress> {
    if (!this.apiKey) {
      throw new Error('Google Maps API key is required');
    }

    try {
      const requestBody = this.buildRequestBody(address);

      const response = await fetch(`${this.baseUrl}?key=${this.apiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || `Google API error: ${response.status}`);
      }

      const data: GoogleValidationResponse = await response.json();
      return this.parseValidationResponse(data, address);

    } catch (error) {
      console.error('Google validation error:', error);
      return {
        ...address,
        isValid: false,
        errorMessage: error instanceof Error ? error.message : 'Unknown validation error'
      };
    }
  }

  private buildRequestBody(address: GoogleAddressRequest) {
    const addressLines = [];
    
    if (address.address1) {
      addressLines.push(address.address1);
    }
    addressLines.push(address.address2);
    addressLines.push(`${address.city}, ${address.state} ${address.zip5}`);

    return {
      address: {
        regionCode: "US",
        addressLines: addressLines.filter(line => line.trim().length > 0)
      },
      enableUspsCass: true
    };
  }

  private parseValidationResponse(
    data: GoogleValidationResponse,
    originalAddress: GoogleAddressRequest
  ): ValidatedAddress {
    const result = data.result;

    if (!result || !result.verdict) {
      return {
        ...originalAddress,
        isValid: false,
        errorMessage: 'Invalid response from Google'
      };
    }

    const verdict = result.verdict;
    const isValid = verdict.addressComplete && 
                    verdict.validationGranularity !== 'GRANULARITY_UNSPECIFIED';

    const postalAddress = result.address?.postalAddress;
    const components = result.address?.addressComponents || [];
    const uspsData = result.uspsData?.standardizedAddress;

    const streetNumber = this.findComponent(components, 'street_number');
    const route = this.findComponent(components, 'route');
    let address1 = '';
    let address2 = '';

    if (originalAddress.address1) {
      address1 = originalAddress.address1;
      address2 = uspsData?.firstAddressLine || 
                 (streetNumber && route ? `${streetNumber} ${route}` : originalAddress.address2);
    } else {
      address2 = uspsData?.firstAddressLine || 
                 (streetNumber && route ? `${streetNumber} ${route}` : originalAddress.address2);
    }

    const zipCode = this.findComponent(components, 'postal_code') || 
                    uspsData?.zipCode || 
                    postalAddress?.postalCode || 
                    originalAddress.zip5;
                    
    const zipCodeSuffix = this.findComponent(components, 'postal_code_suffix') || 
                          uspsData?.zipCodeExtension || 
                          '';

    const validatedAddress: ValidatedAddress = {
      address1,
      address2,
      city: postalAddress?.locality || uspsData?.city || originalAddress.city,
      state: postalAddress?.administrativeArea || uspsData?.state || originalAddress.state,
      zip5: zipCode.replace('-', '').substring(0, 5),
      zip4: zipCodeSuffix,
      isValid,
      formattedAddress: result.address?.formattedAddress
    };

    if (!isValid) {
      validatedAddress.errorMessage = this.determineErrorMessage(verdict);
    }

    if (result.geocode?.location) {
      validatedAddress.geocode = {
        latitude: result.geocode.location.latitude,
        longitude: result.geocode.location.longitude
      };
    }

    if (result.metadata) {
      validatedAddress.isResidential = result.metadata.residential || false;
    }

    return validatedAddress;
  }

  private findComponent(components: GoogleAddressComponent[], type: string): string {
    const component = components.find(c => c.componentType === type);
    return component?.componentName.text || '';
  }

  private determineErrorMessage(verdict: any): string {
    if (!verdict.addressComplete) {
      return 'Address is incomplete';
    }
    
    switch (verdict.validationGranularity) {
      case 'GRANULARITY_UNSPECIFIED':
        return 'Could not validate address';
      case 'SUB_PREMISE':
        return 'Address validated to apartment/unit level';
      case 'PREMISE':
        return 'Address validated successfully';
      case 'PREMISE_PROXIMITY':
        return 'Address is near a valid location but not exact';
      case 'BLOCK':
        return 'Address validated to street block level';
      case 'ROUTE':
        return 'Address validated to street level only';
      case 'OTHER':
        return 'Address could not be fully validated';
      default:
        return 'Address validation uncertain';
    }
  }

  async lookupZipCode(city: string, state: string): Promise<string[]> {
    try {
      const requestBody = {
        address: {
          regionCode: "US",
          addressLines: [`${city}, ${state}`]
        }
      };

      const response = await fetch(`${this.baseUrl}?key=${this.apiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        return [];
      }

      const data: GoogleValidationResponse = await response.json();
      const postalCode = data.result?.address?.postalAddress?.postalCode;
      
      return postalCode ? [postalCode] : [];

    } catch (error) {
      console.error('Google ZIP lookup error:', error);
      return [];
    }
  }
}

export function createGoogleValidator(): GoogleAddressValidator | null {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  
  if (!apiKey) {
    console.warn('⚠️  GOOGLE_MAPS_API_KEY not found in environment');
    return null;
  }

  console.log('✅ Google Address Validator initialized');
  return new GoogleAddressValidator(apiKey);
}
