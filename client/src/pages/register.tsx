import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { registerSchema, type RegisterUser } from "@shared/schema";
import { formatPhoneNumber } from "@shared/phoneUtils";
import { Heart, Eye, EyeOff, Mail, CheckCircle, MapPin, AlertCircle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/hooks/usePageTitle";
import { detectUserTimezone, getTimezoneOptions } from "@/utils/timezone";
import type { USTimezone } from "@shared/schema";
import { useGoogleAutocomplete } from "@/hooks/use-google-autocomplete";
import { APP_NAME } from "@/config/app-config";

const US_STATES = [
  { value: "AL", label: "Alabama" },
  { value: "AK", label: "Alaska" },
  { value: "AZ", label: "Arizona" },
  { value: "AR", label: "Arkansas" },
  { value: "CA", label: "California" },
  { value: "CO", label: "Colorado" },
  { value: "CT", label: "Connecticut" },
  { value: "DC", label: "District of Columbia" },
  { value: "DE", label: "Delaware" },
  { value: "FL", label: "Florida" },
  { value: "GA", label: "Georgia" },
  { value: "HI", label: "Hawaii" },
  { value: "ID", label: "Idaho" },
  { value: "IL", label: "Illinois" },
  { value: "IN", label: "Indiana" },
  { value: "IA", label: "Iowa" },
  { value: "KS", label: "Kansas" },
  { value: "KY", label: "Kentucky" },
  { value: "LA", label: "Louisiana" },
  { value: "ME", label: "Maine" },
  { value: "MD", label: "Maryland" },
  { value: "MA", label: "Massachusetts" },
  { value: "MI", label: "Michigan" },
  { value: "MN", label: "Minnesota" },
  { value: "MS", label: "Mississippi" },
  { value: "MO", label: "Missouri" },
  { value: "MT", label: "Montana" },
  { value: "NE", label: "Nebraska" },
  { value: "NV", label: "Nevada" },
  { value: "NH", label: "New Hampshire" },
  { value: "NJ", label: "New Jersey" },
  { value: "NM", label: "New Mexico" },
  { value: "NY", label: "New York" },
  { value: "NC", label: "North Carolina" },
  { value: "ND", label: "North Dakota" },
  { value: "OH", label: "Ohio" },
  { value: "OK", label: "Oklahoma" },
  { value: "OR", label: "Oregon" },
  { value: "PA", label: "Pennsylvania" },
  { value: "RI", label: "Rhode Island" },
  { value: "SC", label: "South Carolina" },
  { value: "SD", label: "South Dakota" },
  { value: "TN", label: "Tennessee" },
  { value: "TX", label: "Texas" },
  { value: "UT", label: "Utah" },
  { value: "VT", label: "Vermont" },
  { value: "VA", label: "Virginia" },
  { value: "WA", label: "Washington" },
  { value: "WV", label: "West Virginia" },
  { value: "WI", label: "Wisconsin" },
  { value: "WY", label: "Wyoming" }
];

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "es", label: "Español (Spanish)" },
  { value: "zh", label: "中文 (Chinese)" },
  { value: "tl", label: "Tagalog" },
  { value: "vi", label: "Tiếng Việt (Vietnamese)" },
  { value: "ht", label: "Kreyòl Ayisyen (Haitian Creole)" },
];

export default function Register() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);
  const { t } = useLanguage();
  
  // Google Places Autocomplete
  const { inputRef: addressInputRef, scriptLoaded, scriptError } = useGoogleAutocomplete(
    (parsedAddress) => {
      form.setValue("address", parsedAddress.address, { shouldDirty: true });
      form.setValue("city", parsedAddress.city, { shouldDirty: true });
      form.setValue("state", parsedAddress.state, { shouldDirty: true });
      form.setValue("zipCode", parsedAddress.zipCode, { shouldDirty: true });
    }
  );
  
  usePageTitle("Create account");

  const form = useForm<RegisterUser>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: "",
      password: "",
      confirmPassword: "",
      email: "",
      firstName: "",
      lastName: "",
      address: "",
      city: "",
      state: "",
      zipCode: "",
      cellNumber: "",
      preferredLanguage: "en",
      requiredMonthlyHours: "20",
      timezone: "America/New_York", // Default fallback, will be overridden by detection
    },
  });

  // Auto-detect user's timezone on component mount
  useEffect(() => {
    const detectedTimezone = detectUserTimezone();
    form.setValue("timezone", detectedTimezone);
  }, [form]);

  const registerMutation = useMutation({
    mutationFn: async (data: RegisterUser) => {
      const response = await apiRequest("POST", "/api/register", data);
      return response.json();
    },
    onSuccess: (data, variables) => {
      setUserEmail(variables.email);
      setRegistrationSuccess(true);
      
      toast({
        title: t("accountCreatedSuccess"),
        description: t("checkEmailToVerify"),
      });
    },
    onError: (error: any) => {
      // Handle field-specific errors
      if (error.fieldErrors) {
        // Set form errors for specific fields
        Object.entries(error.fieldErrors).forEach(([field, message]) => {
          form.setError(field as keyof RegisterUser, {
            type: "manual",
            message: message as string,
          });
        });
      }
      
      // Show general error message
      toast({
        title: "Registration failed",
        description: error.message || "Please check your information and try again.",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: RegisterUser) => {
    registerMutation.mutate(data);
  };

  // Show success screen after registration
  if (registrationSuccess) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 to-secondary/5 flex items-center justify-center p-4">
        <main id="main-content" tabIndex={-1} className="w-full max-w-md">
          {/* Language Switcher */}
          <div className="flex justify-end mb-4">
            <LanguageSwitcher />
          </div>
          
          <div className="text-center mb-8">
            <div className="flex items-center justify-center mb-4">
              <Heart className="text-primary text-3xl mr-2" />
              <span className="text-2xl font-bold text-gray-900">{t("appName")}</span>
            </div>
          </div>

          <Card>
            <CardHeader className="text-center pb-4">
              <CheckCircle className="h-12 w-12 text-green-600 mx-auto mb-4" />
              <h1 className="text-xl font-semibold">{t("accountCreatedSuccess")}</h1>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert className="border-green-200 bg-green-50">
                <Mail className="h-4 w-4" />
                <AlertDescription>
                  <div className="space-y-3">
                    <p className="font-medium text-green-800">
                      Please check your email to verify your account.
                    </p>
                    <p className="text-sm text-green-700">
                      We've sent a verification email to <strong>{userEmail}</strong>. 
                      Click the verification link in the email to complete your registration.
                    </p>
                    <p className="text-sm text-green-700">
                      You won't be able to log in until your email is verified.
                    </p>
                    <p className="text-sm text-green-700 font-medium">
                      💡 If you don't see the email in a few minutes, please check your spam or junk folder.
                    </p>
                  </div>
                </AlertDescription>
              </Alert>

              <div className="text-center space-y-3">
                <p className="text-sm text-gray-600">
                  <strong>Important:</strong> If you don't see the verification email, please check your spam/junk folder first before contacting support.
                </p>
                <div className="flex gap-2">
                  <Button
                    onClick={() => setLocation("/login")}
                    className="flex-1"
                  >
                    Go to Login
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 to-secondary/5 flex items-center justify-center p-4">
      <main id="main-content" tabIndex={-1} className="w-full max-w-2xl">
        {/* Language Switcher */}
        <div className="flex justify-end mb-4">
          <LanguageSwitcher />
        </div>
        
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4">
            <Heart className="text-primary text-3xl mr-2" />
            <span className="text-2xl font-bold text-gray-900">{t("appName")}</span>
          </div>
          <p className="text-gray-600">{t("createYourAccount")}</p>
        </div>

        <Card>
          <CardHeader className="text-center pb-4">
            <h1 className="text-xl font-semibold">{t("createAccount")}</h1>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* Personal Information */}
              <fieldset>
                <legend className="text-lg font-medium text-gray-900 mb-4">{t("personalInformation")}</legend>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="firstName">{t("firstName")}</Label>
                    <Input
                      id="firstName"
                      type="text"
                      placeholder={t("enterFirstName")}
                      {...form.register("firstName")}
                      className="mt-1"
                      autoComplete="given-name"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.firstName ? "firstName-error" : undefined}
                      aria-invalid={form.formState.errors.firstName ? "true" : "false"}
                    />
                    {form.formState.errors.firstName && (
                      <p id="firstName-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.firstName.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="lastName">{t("lastName")}</Label>
                    <Input
                      id="lastName"
                      type="text"
                      placeholder={t("enterLastName")}
                      {...form.register("lastName")}
                      className="mt-1"
                      autoComplete="family-name"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.lastName ? "lastName-error" : undefined}
                      aria-invalid={form.formState.errors.lastName ? "true" : "false"}
                    />
                    {form.formState.errors.lastName && (
                      <p id="lastName-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.lastName.message}
                      </p>
                    )}
                  </div>
                </div>
              </fieldset>

              {/* Address Information */}
              <fieldset>
                <legend className="text-lg font-medium text-gray-900 mb-4">{t("addressInformation")}</legend>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="address">{t("streetAddress")}</Label>
                    <Input
                      id="address"
                      type="text"
                      placeholder="Start typing your address..."
                      {...form.register("address")}
                      ref={(e) => {
                        form.register("address").ref(e);
                        if (e && addressInputRef) {
                          (addressInputRef as React.MutableRefObject<HTMLInputElement | null>).current = e;
                        }
                      }}
                      className="mt-1"
                      data-testid="input-address-autocomplete"
                      autoComplete="street-address"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.address ? "address-error" : undefined}
                      aria-invalid={form.formState.errors.address ? "true" : "false"}
                    />
                    {!scriptLoaded && !scriptError && (
                      <p className="text-xs text-muted-foreground mt-1">Loading address autocomplete...</p>
                    )}
                    {scriptError && (
                      <p className="text-xs text-destructive mt-1">{scriptError}</p>
                    )}
                    {form.formState.errors.address && (
                      <p id="address-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.address.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    <div>
                      <Label htmlFor="city">{t("city")}</Label>
                      <Input
                        id="city"
                        type="text"
                        placeholder={t("city")}
                        {...form.register("city")}
                        className="mt-1"
                        autoComplete="address-level2"
                        required
                        aria-required="true"
                        aria-describedby={form.formState.errors.city ? "city-error" : undefined}
                        aria-invalid={form.formState.errors.city ? "true" : "false"}
                      />
                      {form.formState.errors.city && (
                        <p id="city-error" className="text-sm text-destructive mt-1" role="alert">
                          {form.formState.errors.city.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="state">{t("state")}</Label>
                      <select
                        id="state"
                        value={form.watch("state") || ""}
                        onChange={(e) => form.setValue("state", e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 mt-1"
                        autoComplete="address-level1"
                        required
                        aria-required="true"
                        aria-describedby={form.formState.errors.state ? "state-error" : undefined}
                        aria-invalid={form.formState.errors.state ? "true" : "false"}
                      >
                        <option value="">{t("selectState")}</option>
                        {US_STATES.map((state) => (
                          <option key={state.value} value={state.value}>
                            {state.label}
                          </option>
                        ))}
                      </select>
                      {form.formState.errors.state && (
                        <p id="state-error" className="text-sm text-destructive mt-1" role="alert">
                          {form.formState.errors.state.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="zipCode">{t("zipCode")}</Label>
                      <Input
                        id="zipCode"
                        type="text"
                        placeholder="12345"
                        {...form.register("zipCode")}
                        className="mt-1"
                        autoComplete="postal-code"
                        required
                        aria-required="true"
                        aria-describedby={form.formState.errors.zipCode ? "zipCode-error" : undefined}
                        aria-invalid={form.formState.errors.zipCode ? "true" : "false"}
                      />
                      {form.formState.errors.zipCode && (
                        <p id="zipCode-error" className="text-sm text-destructive mt-1" role="alert">
                          {form.formState.errors.zipCode.message}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </fieldset>

              {/* Contact Information */}
              <fieldset>
                <legend className="text-lg font-medium text-gray-900 mb-4">{t("contactPreferences")}</legend>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="cellNumber">{t("cellPhoneNumber")}</Label>
                      <Input
                        id="cellNumber"
                        type="tel"
                        placeholder="555-123-4567"
                        {...form.register("cellNumber")}
                        className="mt-1"
                        autoComplete="tel"
                        required
                        aria-required="true"
                        aria-describedby={form.formState.errors.cellNumber ? "cellNumber-error" : undefined}
                        aria-invalid={form.formState.errors.cellNumber ? "true" : "false"}
                      />
                      {form.formState.errors.cellNumber && (
                        <p id="cellNumber-error" className="text-sm text-destructive mt-1" role="alert">
                          {form.formState.errors.cellNumber.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="preferredLanguage">{t("preferredLanguage")}</Label>
                      <select
                        id="preferredLanguage"
                        value={form.watch("preferredLanguage") || ""}
                        onChange={(e) => form.setValue("preferredLanguage", e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 mt-1"
                        autoComplete="language"
                        aria-describedby={form.formState.errors.preferredLanguage ? "preferredLanguage-error" : undefined}
                        aria-invalid={form.formState.errors.preferredLanguage ? "true" : "false"}
                      >
                        <option value="">{t("selectLanguage")}</option>
                        {LANGUAGES.map((lang) => (
                          <option key={lang.value} value={lang.value}>
                            {lang.label}
                          </option>
                        ))}
                      </select>
                      {form.formState.errors.preferredLanguage && (
                        <p id="preferredLanguage-error" className="text-sm text-descriptive mt-1" role="alert">
                          {form.formState.errors.preferredLanguage.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="timezone">Timezone</Label>
                    <select
                      id="timezone"
                      data-testid="select-timezone"
                      value={form.watch("timezone") || ""}
                      onChange={(e) => form.setValue("timezone", e.target.value as USTimezone)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 mt-1"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.timezone ? "timezone-error timezone-help" : "timezone-help"}
                      aria-invalid={form.formState.errors.timezone ? "true" : "false"}
                    >
                      <option value="">Select Timezone</option>
                      {getTimezoneOptions().map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </select>
                    {form.formState.errors.timezone && (
                      <p id="timezone-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.timezone.message}
                      </p>
                    )}
                    <p id="timezone-help" className="text-sm text-gray-500 mt-1">
                      Your timezone has been auto-detected. You can change it if needed.
                    </p>
                  </div>
                </div>
              </fieldset>

              {/* Username Field - Moved to top */}
              <fieldset>
                <legend className="text-lg font-medium text-gray-900 mb-4">{t("accountInformation")}</legend>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="username">{t("username")} *</Label>
                    <Input
                      id="username"
                      type="text"
                      placeholder={t("chooseUsername")}
                      {...form.register("username")}
                      className="mt-1"
                      autoComplete="username"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.username ? "username-error" : undefined}
                      aria-invalid={form.formState.errors.username ? "true" : "false"}
                    />
                    {form.formState.errors.username && (
                      <p id="username-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.username.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="email">{t("emailAddress")} *</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder={t("enterEmail")}
                      {...form.register("email")}
                      className="mt-1"
                      autoComplete="email"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.email ? "email-error" : undefined}
                      aria-invalid={form.formState.errors.email ? "true" : "false"}
                    />
                    {form.formState.errors.email && (
                      <p id="email-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="password">{t("password")}</Label>
                      <div className="relative mt-1">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          placeholder={t("createPassword")}
                          {...form.register("password")}
                          autoComplete="new-password"
                          required
                          aria-required="true"
                          aria-describedby={form.formState.errors.password ? "password-error" : undefined}
                          aria-invalid={form.formState.errors.password ? "true" : "false"}
                        />
                        <button
                          type="button"
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          title={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                        </button>
                      </div>
                      {form.formState.errors.password && (
                        <p id="password-error" className="text-sm text-destructive mt-1" role="alert">
                          {form.formState.errors.password.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="confirmPassword">{t("confirmPassword")}</Label>
                      <div className="relative mt-1">
                        <Input
                          id="confirmPassword"
                          type={showConfirmPassword ? "text" : "password"}
                          placeholder={t("confirmYourPassword")}
                          {...form.register("confirmPassword")}
                          autoComplete="new-password"
                          required
                          aria-required="true"
                          aria-describedby={form.formState.errors.confirmPassword ? "confirmPassword-error" : undefined}
                          aria-invalid={form.formState.errors.confirmPassword ? "true" : "false"}
                        />
                        <button
                          type="button"
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                          title={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                        >
                          {showConfirmPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                        </button>
                      </div>
                      {form.formState.errors.confirmPassword && (
                        <p id="confirmPassword-error" className="text-sm text-destructive mt-1" role="alert">
                          {form.formState.errors.confirmPassword.message}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </fieldset>

              {/* SMS Consent */}
              <div className="border rounded-lg p-4 bg-slate-50">
                <div className="flex items-start space-x-3">
                  <Checkbox
                    id="smsConsent"
                    checked={smsConsent}
                    onCheckedChange={(checked) => setSmsConsent(checked === true)}
                    className="mt-0.5"
                  />
                  <div className="flex-1">
                    <label htmlFor="smsConsent" className="text-sm text-slate-700 cursor-pointer leading-relaxed">
                      I consent to receive service-related text messages from {APP_NAME} regarding account activity, compliance reminders, and document requests at the phone number provided.
                    </label>
                    <p className="text-xs text-slate-500 mt-2">
                      Message frequency varies. Message and data rates may apply.
                      <br />
                      Reply STOP to opt out. Reply HELP for help.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      See{" "}
                      <Link href="/sms-terms" className="text-blue-600 hover:underline">SMS & Messaging Terms</Link>,{" "}
                      <Link href="/privacy-security" className="text-blue-600 hover:underline">Privacy Policy</Link>, and{" "}
                      <Link href="/terms-conditions" className="text-blue-600 hover:underline">Terms & Conditions</Link>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setLocation("/login")}
                >
                  {t('cancel')}
                </Button>
                <Button
                  type="submit"
                  className="flex-1"
                  disabled={registerMutation.isPending}
                >
                  {registerMutation.isPending ? t('creatingAccount') : t('createAccount')}
                </Button>
              </div>
            </form>

            <div className="mt-6 text-center">
              <p className="text-sm text-gray-600">
                Already have an account?{" "}
                <Link href="/login" className="text-primary hover:underline font-medium">
                  Sign in here
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}