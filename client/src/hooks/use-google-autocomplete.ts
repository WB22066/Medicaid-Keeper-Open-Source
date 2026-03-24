import { useEffect, useRef, useState } from "react";

// Extend Window interface for Google Maps
declare global {
  interface Window {
    google?: {
      maps?: {
        places?: {
          Autocomplete: new (
            input: HTMLInputElement,
            options?: google.maps.places.AutocompleteOptions
          ) => google.maps.places.Autocomplete;
        };
      };
    };
  }
}

// Google Maps types
declare namespace google.maps.places {
  interface AutocompleteOptions {
    componentRestrictions?: { country: string | string[] };
    fields?: string[];
    types?: string[];
  }

  interface Autocomplete {
    addListener(event: string, handler: () => void): void;
    getPlace(): PlaceResult;
  }

  interface PlaceResult {
    address_components?: AddressComponent[];
    formatted_address?: string;
  }

  interface AddressComponent {
    long_name: string;
    short_name: string;
    types: string[];
  }
}

export interface ParsedAddress {
  address: string;
  city: string;
  state: string;
  zipCode: string;
  formattedAddress: string;
}

export function useGoogleAutocomplete(
  onAddressSelect: (address: ParsedAddress) => void
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const onAddressSelectRef = useRef(onAddressSelect);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);

  // Keep callback ref updated to avoid stale closures
  useEffect(() => {
    onAddressSelectRef.current = onAddressSelect;
  }, [onAddressSelect]);

  // Load Google Places API script
  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

    if (!apiKey) {
      setScriptError("Google Maps API key not configured");
      return;
    }

    // Check if script already loaded
    if (window.google?.maps?.places) {
      setScriptLoaded(true);
      return;
    }

    // Check if script is already being loaded
    const existingScript = document.querySelector(
      'script[src*="maps.googleapis.com"]'
    );
    if (existingScript) {
      // Check if it's already loaded
      if (window.google?.maps?.places) {
        setScriptLoaded(true);
        return;
      }
      existingScript.addEventListener("load", () => setScriptLoaded(true));
      // Also poll in case the load event already fired
      const checkInterval = setInterval(() => {
        if (window.google?.maps?.places) {
          clearInterval(checkInterval);
          setScriptLoaded(true);
        }
      }, 100);
      // Clear interval after 5 seconds to avoid memory leak
      setTimeout(() => clearInterval(checkInterval), 5000);
      return;
    }

    // Load the script
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
    script.async = true;
    script.defer = true;

    script.onload = () => setScriptLoaded(true);

    script.onerror = () => {
      setScriptError("Failed to load Google Maps API");
    };

    document.head.appendChild(script);
  }, []);

  // Initialize autocomplete when script is loaded
  useEffect(() => {
    if (!scriptLoaded || !window.google?.maps?.places) {
      return;
    }

    // Wait for input ref to be available (may take a render cycle)
    const initAutocomplete = () => {
      if (!inputRef.current) {
        setTimeout(initAutocomplete, 100);
        return;
      }

      // Don't reinitialize if already done
      if (autocompleteRef.current) {
        return;
      }

      try {
        // Initialize autocomplete with US restrictions
        autocompleteRef.current = new window.google.maps.places.Autocomplete(
          inputRef.current,
          {
            componentRestrictions: { country: "us" },
            fields: ["address_components", "formatted_address"],
            types: ["address"],
          }
        );

        // Listen for place selection
        if (autocompleteRef.current) {
          autocompleteRef.current.addListener("place_changed", () => {
          const place = autocompleteRef.current?.getPlace();

          if (!place?.address_components) {
            return;
          }

          // Parse address components
          let streetNumber = "";
          let route = "";
          let city = "";
          let state = "";
          let zip5 = "";
          let zip4 = "";

          place.address_components.forEach((component) => {
            const type = component.types[0];
            if (type === "street_number") {
              streetNumber = component.long_name;
            } else if (type === "route") {
              route = component.long_name;
            } else if (type === "locality") {
              city = component.long_name;
            } else if (type === "administrative_area_level_1") {
              state = component.short_name;
            } else if (type === "postal_code") {
              zip5 = component.long_name;
            } else if (type === "postal_code_suffix") {
              zip4 = component.long_name;
            }
          });

          // Build parsed address
          const address = streetNumber && route ? `${streetNumber} ${route}` : route;
          const zipCode = zip4 ? `${zip5}-${zip4}` : zip5;

          console.log('🗺️ Google Autocomplete parsed:', { address, city, state, zipCode });
          
          // Use ref to always call the latest callback (avoids stale closure)
          onAddressSelectRef.current({
            address,
            city,
            state,
            zipCode,
            formattedAddress: place.formatted_address || "",
          });
        });
        }
      } catch (error) {
        setScriptError("Failed to initialize autocomplete");
        console.error("Autocomplete error:", error);
      }
    };

    // Start initialization
    initAutocomplete();
  }, [scriptLoaded]);

  return {
    inputRef,
    scriptLoaded,
    scriptError,
  };
}
