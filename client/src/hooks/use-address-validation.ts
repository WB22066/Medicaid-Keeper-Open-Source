import { useState } from 'react';

interface AddressData {
  address: string;
  city: string;
  state: string;
  zipCode: string;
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

export function useAddressValidation() {
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidatedAddress | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const validateAddress = async (addressData: AddressData) => {
    if (!addressData.address || !addressData.city || !addressData.state || !addressData.zipCode) {
      setValidationError("Please fill in all address fields");
      return null;
    }

    setValidating(true);
    setValidationError(null);
    setValidationResult(null);

    try {
      const response = await fetch('/api/address/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          address2: addressData.address,
          city: addressData.city,
          state: addressData.state,
          zip5: addressData.zipCode.replace(/\D/g, '').substring(0, 5),
        }),
      });

      if (!response.ok) {
        throw new Error('Address validation failed');
      }

      const result: ValidatedAddress = await response.json();
      setValidationResult(result);
      return result;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Failed to validate address';
      setValidationError(errorMsg);
      return null;
    } finally {
      setValidating(false);
    }
  };

  const clearValidation = () => {
    setValidationResult(null);
    setValidationError(null);
  };

  return {
    validateAddress,
    validating,
    validationResult,
    validationError,
    clearValidation,
  };
}
