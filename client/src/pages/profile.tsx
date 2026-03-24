import { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { SkipLink } from "@/components/ui/skip-link";
import { ArrowLeft, User as UserIcon, Save, Trash2, AlertTriangle, ChevronDown, ChevronRight, Eye, EyeOff, MapPin, AlertCircle, CheckCircle } from "lucide-react";
import { Link, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { z } from "zod";
import { updateUserSchema, changePasswordSchema, type UpdateUser, type ChangePassword, type USTimezone, type User } from "@shared/schema";
import { formatPhoneNumber } from "@shared/phoneUtils";
import { getTimezoneOptions } from "@/utils/timezone";
import { useGoogleAutocomplete } from "@/hooks/use-google-autocomplete";
import { Alert, AlertDescription } from "@/components/ui/alert";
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

export default function Profile() {
  const { user: loggedInUser } = useAuth();
  const { toast } = useToast();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const searchParams = useSearch();
  
  // Check if we're viewing another user's profile
  const viewUserId = new URLSearchParams(searchParams).get('userId');
  const isViewingOtherUser = !!viewUserId && viewUserId !== loggedInUser?.id;
  
  usePageTitle(isViewingOtherUser ? "Enrollee Profile" : "Profile");
  const [personalInfoExpanded, setPersonalInfoExpanded] = useState(true);
  const [passwordExpanded, setPasswordExpanded] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Fetch other user's data if viewing someone else's profile
  const { data: viewedUserData } = useQuery<User>({
    queryKey: [`/api/users/${viewUserId}`],
    enabled: isViewingOtherUser && !!viewUserId,
  });
  
  // Use viewed user data if available, otherwise use logged-in user
  const user = isViewingOtherUser && viewedUserData ? viewedUserData : loggedInUser;
  const isEnrollee = (user?.userRole === 'enrollee') || (!user?.userRole);
  const enrolleeData = user as any;

  // Load dashboard stats to get compliance status (only for logged-in user, not for viewed user)
  const { data: dashboardStats } = useQuery<{
    currentHours: number;
    requiredHours: number;
    percentageComplete: number;
    complianceStatus?: string;
    isCompliant?: boolean;
  }>({
    queryKey: ["/api/dashboard/stats"],
    enabled: !isViewingOtherUser && !!user?.id,
  });
  
  const form = useForm<UpdateUser>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: {
      username: user?.username || "",
      email: user?.email || "",
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      address: enrolleeData?.address || "",
      city: enrolleeData?.city || "",
      state: enrolleeData?.state || "",
      zipCode: enrolleeData?.zipCode || "",
      cellNumber: enrolleeData?.cellNumber || "",
      preferredLanguage: user?.preferredLanguage || "en",
      timezone: (user?.timezone as USTimezone) || "America/New_York",
      birthdate: enrolleeData?.birthdate ? new Date(enrolleeData.birthdate).toISOString().split('T')[0] : "",
    },
  });
  
  // Google Places Autocomplete - wrap callback in useCallback to prevent stale closure
  const handleAddressSelect = useCallback((parsedAddress: { address: string; city: string; state: string; zipCode: string }) => {
    console.log('🗺️ Address selected from autocomplete:', parsedAddress);
    form.setValue("address", parsedAddress.address, { shouldDirty: true, shouldValidate: true });
    form.setValue("city", parsedAddress.city, { shouldDirty: true, shouldValidate: true });
    form.setValue("state", parsedAddress.state, { shouldDirty: true, shouldValidate: true });
    form.setValue("zipCode", parsedAddress.zipCode, { shouldDirty: true, shouldValidate: true });
    console.log('🗺️ Form values after setValue:', { 
      address: form.getValues("address"), 
      city: form.getValues("city"), 
      state: form.getValues("state"), 
      zipCode: form.getValues("zipCode") 
    });
  }, [form]);

  const { inputRef: addressInputRef, scriptLoaded, scriptError } = useGoogleAutocomplete(handleAddressSelect);

  // Reset form when user data changes
  useEffect(() => {
    if (user) {
      form.reset({
        username: user.username || "",
        email: user.email || "",
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        address: enrolleeData?.address || "",
        city: enrolleeData?.city || "",
        state: enrolleeData?.state || "",
        zipCode: enrolleeData?.zipCode || "",
        cellNumber: enrolleeData?.cellNumber || "",
        preferredLanguage: user.preferredLanguage || "en",
        timezone: (user.timezone as USTimezone) || "America/New_York",
        birthdate: enrolleeData?.birthdate ? new Date(enrolleeData.birthdate).toISOString().split('T')[0] : "",
      });
    }
  }, [user, form, enrolleeData]);

  const passwordForm = useForm<ChangePassword>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });



  const updateProfileMutation = useMutation({
    mutationFn: async (data: UpdateUser) => {
      const response = await apiRequest("PATCH", "/api/profile", data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Profile Updated",
        description: "Your profile information has been successfully updated.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (data: ChangePassword) => {
      const response = await apiRequest("PATCH", "/api/change-password", data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Password Changed",
        description: "Your password has been successfully updated.",
      });
      passwordForm.reset();
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("DELETE", "/api/account", {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Account Deleted",
        description: "Your account has been permanently deleted.",
      });
      // Redirect to home page
      window.location.href = "/";
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });









  const onSubmit = (data: UpdateUser) => {
    updateProfileMutation.mutate(data);
  };

  const onPasswordSubmit = (data: ChangePassword) => {
    changePasswordMutation.mutate(data);
  };






  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">Loading profile...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <SkipLink href="#main-content">
        Skip to main content
      </SkipLink>
      <div className="min-h-screen bg-background">
        {/* Header */}
        <header className="bg-white shadow-sm border-b border-gray-200" role="banner">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center h-16">
            <Link href="/dashboard">
              <Button variant="ghost" size="sm" className="mr-4">
                <ArrowLeft size={16} className="mr-2" />
{t("backToDashboard")}
              </Button>
            </Link>
            <div className="flex items-center">
              <UserIcon className="text-primary text-2xl mr-3" />
              <h1 className="text-xl font-semibold text-gray-900">{t("profileSettings")}</h1>
            </div>
          </div>
        </div>
      </header>

      {/* View-only banner when viewing another user's profile */}
      {isViewingOtherUser && (
        <div className="bg-blue-50 border-b border-blue-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
            <div className="flex items-center gap-2 text-blue-800">
              <AlertCircle className="w-5 h-5" />
              <p className="text-sm font-medium">
                Viewing {user?.firstName} {user?.lastName}'s Profile (Read-Only)
              </p>
            </div>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid gap-8">
          {/* Personal Information */}
          <Card>
            <Collapsible open={personalInfoExpanded} onOpenChange={setPersonalInfoExpanded}>
              <CollapsibleTrigger asChild>
                <div className="w-full cursor-pointer">
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <UserIcon className="w-5 h-5" />
{t("personalInformation")}
                      </div>
                      {personalInfoExpanded ? (
                        <ChevronDown className="w-5 h-5" />
                      ) : (
                        <ChevronRight className="w-5 h-5" />
                      )}
                    </CardTitle>
                    <CardDescription>
{t("updatePersonalDetails")}
                    </CardDescription>
                  </CardHeader>
                </div>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                  {/* Username Field - Moved to top */}
                  <FormField
                    control={form.control}
                    name="username"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("username")}</FormLabel>
                        <FormControl>
                          <Input placeholder={t("enterUsername")} {...field} disabled={isViewingOtherUser} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Name Fields */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="firstName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("firstName")}</FormLabel>
                          <FormControl>
                            <Input placeholder={t("enterFirstName")} {...field} disabled={isViewingOtherUser} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="lastName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("lastName")}</FormLabel>
                          <FormControl>
                            <Input placeholder={t("enterLastName")} {...field} disabled={isViewingOtherUser} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {isEnrollee && (
                  <FormField
                    control={form.control}
                    name="birthdate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("birthdate")}</FormLabel>
                        <FormControl>
                          <Input 
                            type="date" 
                            {...field} 
                            value={field.value ? new Date(field.value).toISOString().split('T')[0] : ''}
                            onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value).toISOString() : '')}
                            disabled={isViewingOtherUser}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  )}

                  {/* Email Field */}
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("emailAddress")}</FormLabel>
                        <FormControl>
                          <Input 
                            type="email" 
                            placeholder={t("enterEmail")} 
                            {...field} 
                            value={field.value || ''}
                            disabled={isViewingOtherUser}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {isEnrollee && (
                  <>
                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("streetAddress")}</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="Start typing your address..." 
                            {...field} 
                            value={field.value || ""}
                            ref={(e) => {
                              field.ref(e);
                              if (e && addressInputRef) {
                                (addressInputRef as React.MutableRefObject<HTMLInputElement | null>).current = e;
                              }
                            }}
                            data-testid="input-address-autocomplete-profile"
                            disabled={isViewingOtherUser}
                          />
                        </FormControl>
                        {!scriptLoaded && !scriptError && (
                          <p className="text-xs text-muted-foreground mt-1">Loading address autocomplete...</p>
                        )}
                        {scriptError && (
                          <p className="text-xs text-destructive mt-1">{scriptError}</p>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormField
                      control={form.control}
                      name="city"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("city")}</FormLabel>
                          <FormControl>
                            <Input placeholder="Enter your city" {...field} value={field.value || ""} disabled={isViewingOtherUser} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="state"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("state")}</FormLabel>
                          <FormControl>
                            <select 
                              {...field}
                              value={field.value || ""}
                              onChange={field.onChange}
                              data-testid="input-state"
                              disabled={isViewingOtherUser}
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <option value="">{t("selectState")}</option>
                              {US_STATES.map((state) => (
                                <option key={state.value} value={state.value} data-testid={`option-state-${state.value}`}>
                                  {state.label}
                                </option>
                              ))}
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="zipCode"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("zipCode")}</FormLabel>
                          <FormControl>
                            <Input placeholder={t("zipCode")} {...field} value={field.value || ""} disabled={isViewingOtherUser} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="cellNumber"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("cellPhoneNumber")}</FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="555-123-4567" 
                              {...field} 
                              value={field.value ? formatPhoneNumber(field.value) : ''}
                              onChange={(e) => field.onChange(e.target.value)}
                              disabled={isViewingOtherUser}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  </>
                  )}

                  {/* Preferences */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="preferredLanguage"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("preferredLanguage")}</FormLabel>
                          <FormControl>
                            <select 
                              {...field}
                              value={field.value || ""}
                              onChange={field.onChange}
                              disabled={isViewingOtherUser}
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <option value="">{t("selectLanguage")}</option>
                              <option value="en">English</option>
                              <option value="es">Español (Spanish)</option>
                              <option value="zh">中文 (Chinese)</option>
                              <option value="tl">Tagalog</option>
                              <option value="vi">Tiếng Việt (Vietnamese)</option>
                              <option value="ht">Kreyòl Ayisyen (Haitian Creole)</option>
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* Timezone Field */}
                  <FormField
                    control={form.control}
                    name="timezone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Timezone</FormLabel>
                        <FormControl>
                          <select 
                            {...field}
                            value={field.value || ""}
                            onChange={(e) => field.onChange(e.target.value as USTimezone)}
                            data-testid="select-timezone"
                            disabled={isViewingOtherUser}
                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <option value="">Select Timezone</option>
                            {getTimezoneOptions().map((tz) => (
                              <option key={tz.value} value={tz.value} data-testid={`option-timezone-${tz.value}`}>
                                {tz.label}
                              </option>
                            ))}
                          </select>
                        </FormControl>
                        <FormDescription>
                          Your timezone is used for activity logging and compliance calculations.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {!isViewingOtherUser && (
                    <div className="flex justify-end space-x-4">
                      <Link href="/">
                        <Button type="button" variant="outline">
                          {t("cancel")}
                        </Button>
                      </Link>
                      <Button 
                        type="submit" 
                        disabled={updateProfileMutation.isPending}
                        className="min-w-[120px]"
                      >
                        {updateProfileMutation.isPending ? (
                          t("updating")
                        ) : (
                          <>
                            <Save size={16} className="mr-2" aria-hidden="true" />
                            {t("updateProfile")}
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </form>
              </Form>
                </CardContent>
              </CollapsibleContent>
            </Collapsible>
          </Card>


          {/* Change Password */}
          {!isViewingOtherUser && (
            <Card>
              <Collapsible open={passwordExpanded} onOpenChange={setPasswordExpanded}>
                <CollapsibleTrigger asChild>
                  <div className="w-full cursor-pointer">
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-5 h-5" />
                          Change Password
                        </div>
                        {passwordExpanded ? (
                          <ChevronDown className="w-5 h-5" />
                        ) : (
                          <ChevronRight className="w-5 h-5" />
                        )}
                      </CardTitle>
                      <CardDescription>
                        Update your account password. Make sure to use a strong password.
                      </CardDescription>
                    </CardHeader>
                  </div>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent>
                <Form {...passwordForm}>
                  <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="space-y-6">
                    <FormField
                      control={passwordForm.control}
                      name="currentPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Current Password</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showCurrentPassword ? "text" : "password"} 
                                placeholder="Enter your current password" 
                                {...field} 
                                className="pr-10"
                                autoComplete="current-password"
                                required
                                aria-required="true"
                              />
                              <button
                                type="button"
                                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                                aria-label={showCurrentPassword ? "Hide password" : "Show password"}
                                title={showCurrentPassword ? "Hide password" : "Show password"}
                              >
                                {showCurrentPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                              </button>
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={passwordForm.control}
                      name="newPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>New Password</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showNewPassword ? "text" : "password"} 
                                placeholder="Enter your new password" 
                                {...field} 
                                className="pr-10"
                                autoComplete="new-password"
                                required
                                aria-required="true"
                              />
                              <button
                                type="button"
                                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                onClick={() => setShowNewPassword(!showNewPassword)}
                                aria-label={showNewPassword ? "Hide password" : "Show password"}
                                title={showNewPassword ? "Hide password" : "Show password"}
                              >
                                {showNewPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                              </button>
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={passwordForm.control}
                      name="confirmPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Confirm New Password</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input 
                                type={showConfirmPassword ? "text" : "password"} 
                                placeholder="Confirm your new password" 
                                {...field} 
                                className="pr-10"
                                autoComplete="new-password"
                                required
                                aria-required="true"
                              />
                              <button
                                type="button"
                                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                                title={showConfirmPassword ? "Hide password" : "Show password"}
                              >
                                {showConfirmPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                              </button>
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="flex justify-end">
                      <Button 
                        type="submit" 
                        disabled={changePasswordMutation.isPending}
                        className="min-w-[140px]"
                      >
                        {changePasswordMutation.isPending ? (
                          "Changing..."
                        ) : (
                          "Change Password"
                        )}
                      </Button>
                    </div>
                  </form>
                </Form>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          )}

          {/* Danger Zone - only for enrollees */}
          {isEnrollee && !isViewingOtherUser && (
          <Card className="border-red-200">
            <CardHeader>
              <CardTitle className="text-red-600 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                Danger Zone
              </CardTitle>
              <CardDescription>
                Permanently delete your account and all associated data. This action cannot be undone.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button 
                    variant="destructive" 
                    className="w-full"
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Delete Account
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2 text-red-600">
                      <AlertTriangle className="w-5 h-5" />
                      Are you absolutely sure?
                    </AlertDialogTitle>
                    <AlertDialogDescription className="space-y-2">
                      <p>This will permanently delete your account and all associated data including:</p>
                      <ul className="list-disc list-inside space-y-1 text-sm">
                        <li>Your profile information</li>
                        <li>All logged activities</li>
                        <li>Uploaded documents and files</li>
                        <li>Activity history and reports</li>
                      </ul>
                      <p className="font-semibold text-red-600 mt-3">
                        This action cannot be undone. You will need to create a new account to use {APP_NAME} again.
                      </p>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => deleteAccountMutation.mutate()}
                      disabled={deleteAccountMutation.isPending}
                      className="bg-red-600 hover:bg-red-700"
                    >
                      {deleteAccountMutation.isPending ? "Deleting..." : "Yes, delete my account"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
          )}
        </div>
      </main>
      </div>
    </>
  );
}

