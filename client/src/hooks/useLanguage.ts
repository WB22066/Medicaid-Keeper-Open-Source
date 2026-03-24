import { useState, useEffect } from "react";
import { APP_NAME } from "@/config/app-config";

// Translation dictionaries
const translations = {
  en: {
    // Login page
    welcomeBack: "Welcome back!",
    signInToAccount: "Sign in to your account",
    usernameOrEmail: "Username or Email",
    password: "Password",
    login: "Login",
    dontHaveAccount: "Don't have an account?",
    createAccount: "Create Account",
    forgotPassword: "Forgot Password?",
    loginFailed: "Login failed",
    invalidCredentials: "Invalid username or password",
    emailNotVerified: "Your email address has not been verified",
    checkEmailToVerify: "Please check your email to verify your account",
    resendVerification: "Resend Verification Email",
    verificationSent: "Verification email sent",
    checkInboxForLink: "Please check your inbox for the verification link",
    
    // Registration page
    createYourAccount: "Create your account to start tracking activities",
    personalInformation: "Personal Information",
    username: "Username",
    chooseUsername: "Choose a username",
    emailAddress: "Email Address",
    enterEmail: "Enter your email address",
    firstName: "First Name",
    enterFirstName: "Enter your first name",
    lastName: "Last Name",
    enterLastName: "Enter your last name",
    addressInformation: "Address Information",
    streetAddress: "Street Address",
    enterAddress: "Enter your address",
    city: "City",
    state: "State",
    selectState: "Select state",
    zipCode: "ZIP Code",
    contactPreferences: "Contact & Preferences",
    cellPhoneNumber: "Cell Phone Number",
    preferredLanguage: "Preferred Language",
    selectLanguage: "Select language",
    accountInformation: "Account Information",
    createPassword: "Create a password",
    confirmPassword: "Confirm Password",
    confirmYourPassword: "Confirm your password",
    requiredMonthlyHours: "Required Monthly Hours",
    alreadyHaveAccount: "Already have an account?",
    signIn: "Sign In",
    // Success messages
    accountCreatedSuccess: "Account Created Successfully!",
    verificationEmailSent: "We've sent a verification email to",
    clickVerificationLink: "Click the verification link in the email to complete your registration",
    cantLoginUntilVerified: "You won't be able to log in until your email is verified",
    didntReceiveEmail: "Didn't receive the email? Check your spam folder or contact support",
    goToLogin: "Go to Login",
    
    appName: APP_NAME,
    
    loading: "Loading...",
    logout: "Logout",
    viewAllActivities: "View All Activities", 
    sendFeedback: "Send Feedback",
    onTrack: "On Track",
    behindSchedule: "Behind Schedule", 
    completed: "Completed",
    currentProgress: "Current Progress",
    hoursCompleted: "hours completed this month",
    hoursRequired: "hours required",
    daysUntilDeadline: "days until deadline",
    activitiesLogged: "activities logged",
    addNewActivity: "Add New Activity",
    editActivity: "Edit Activity",
    viewActivity: "View Activity",
    createActivityDescription: "Create a new activity by filling out the form below.",
    editActivityDescription: "Edit activity details including type, dates, hours, description, and attachments.",
    recentActivities: "Recent Activities",
    noActivitiesFound: "No activities found",
    startAddingActivities: "Start adding activities to track your progress",
    viewAll: "View All",
    
    // Activity types
    employment: "Employment",
    workPrograms: "Work Programs",
    educationalPrograms: "Educational Programs",
    communityService: "Community Service",
    
    // Filter and view options
    allTypes: "All Types",
    all: "All",
    list: "List",
    calendar: "Calendar",
    export: "Export",
    searchActivities: "Search activities...",
    
    // Actions
    save: "Save",
    saving: "Saving...",
    cancel: "Cancel",
    delete: "Delete", 
    deleting: "Deleting...",
    saveActivity: "Save Activity",
    
    // Messages
    success: "Success",
    error: "Error",
    fileTooLarge: "File too large",
    fileRemoved: "File removed",
    downloadFailed: "Download failed",
    attachmentDeletedSuccessfully: "Attachment deleted successfully",
    failedToDeleteAttachment: "Failed to delete attachment",
    unableToDeleteActivity: "Unable to delete activity",
    unableToSaveActivity: "Unable to save activity",
    
    // Activity form
    activityType: "Activity Type",
    description: "Description",
    describeActivity: "Describe your activity...",
    hours: "Hours",
    date: "Date",
    uploadFile: "Upload File",
    addActivity: "Add Activity",
    creating: "Creating...",
    
    // Sidebar
    textLogging: "Text Logging (Future)",
    sendActivitiesViaText: "Send activities via text message",
    textTo: "Text to:",
    formatExample: "Format: [TYPE] [HOURS] [DESCRIPTION]",
    typesExample: "Types: EMP, WORK, EDU, COMM",
    examples: "Examples:",
    jobExample: "EMP 2.5 Applied to ABC Company",
    workExample: "WORK 8 Restaurant shift today", 
    trainingExample: "EDU 1.5 SQL tutorial online",
    volunteerExample: "COMM 3 Helped at shelter",
    textHelp: "Text 'HELP' for instructions",
    reports: "Reports",
    generateReports: "Generate compliance reports",
    monthlyReport: "Report",
    customRange: "Previous Activity Reports",
    stateRequirements: "State Requirements",
    requirements: "Requirements:",
    hoursPerMonth: "20 hours/month minimum",
    reportDeadline: "Report by 15th of each month",
    jobSearchCount: "Job search activities count",
    viewFullRequirements: "View Full Requirements (Future)",
    notifications: "Notifications",
    deadlineReminder: "Deadline Reminder",
    reportDueIn: "Report due in 12 days",
    goalProgress: "Goal Progress",
    percentComplete: "90% of monthly hours completed",
    viewAllNotifications: "View All Notifications"
  },
  es: {
    // Login page
    welcomeBack: "¡Bienvenido de nuevo!",
    signInToAccount: "Inicia sesión en tu cuenta",
    usernameOrEmail: "Nombre de usuario o Email",
    password: "Contraseña",
    login: "Iniciar Sesión",
    dontHaveAccount: "¿No tienes una cuenta?",
    createAccount: "Crear Cuenta",
    forgotPassword: "¿Olvidaste tu Contraseña?",
    loginFailed: "Error de inicio de sesión",
    invalidCredentials: "Nombre de usuario o contraseña inválidos",
    emailNotVerified: "Tu dirección de email no ha sido verificada",
    checkEmailToVerify: "Por favor revisa tu email para verificar tu cuenta",
    resendVerification: "Reenviar Email de Verificación",
    verificationSent: "Email de verificación enviado",
    checkInboxForLink: "Por favor revisa tu bandeja de entrada para el enlace de verificación",
    
    // Registration page
    createYourAccount: "Crea tu cuenta para comenzar a rastrear actividades",
    personalInformation: "Información Personal",
    username: "Nombre de Usuario",
    chooseUsername: "Elige un nombre de usuario",
    emailAddress: "Dirección de Email",
    enterEmail: "Ingresa tu dirección de email",
    firstName: "Nombre",
    enterFirstName: "Ingresa tu nombre",
    lastName: "Apellido",
    enterLastName: "Ingresa tu apellido",
    addressInformation: "Información de Dirección",
    streetAddress: "Dirección",
    enterAddress: "Ingresa tu dirección",
    city: "Ciudad",
    state: "Estado",
    selectState: "Selecciona estado",
    zipCode: "Código Postal",
    contactPreferences: "Contacto y Preferencias",
    cellPhoneNumber: "Número de Teléfono Celular",
    preferredLanguage: "Idioma Preferido",
    selectLanguage: "Selecciona idioma",
    accountInformation: "Información de Cuenta",
    createPassword: "Crea una contraseña",
    confirmPassword: "Confirmar Contraseña",
    confirmYourPassword: "Confirma tu contraseña",
    requiredMonthlyHours: "Horas Mensuales Requeridas",
    alreadyHaveAccount: "¿Ya tienes una cuenta?",
    signIn: "Iniciar Sesión",
    // Success messages
    accountCreatedSuccess: "¡Cuenta Creada Exitosamente!",
    verificationEmailSent: "Hemos enviado un email de verificación a",
    clickVerificationLink: "Haz clic en el enlace de verificación en el email para completar tu registro",
    cantLoginUntilVerified: "No podrás iniciar sesión hasta que tu email sea verificado",
    didntReceiveEmail: "¿No recibiste el email? Revisa tu carpeta de spam o contacta soporte",
    goToLogin: "Ir a Iniciar Sesión",
    
    appName: APP_NAME,
    
    loading: "Cargando...",
    logout: "Cerrar Sesión",
    viewAllActivities: "Ver Todas las Actividades",
    sendFeedback: "Enviar Comentarios", 
    onTrack: "En Buen Camino",
    behindSchedule: "Atrasado",
    completed: "Completado",
    currentProgress: "Progreso Actual",
    hoursCompleted: "horas completadas este mes",
    hoursRequired: "horas requeridas",
    daysUntilDeadline: "días hasta la fecha límite",
    activitiesLogged: "actividades registradas",
    addNewActivity: "Agregar Nueva Actividad",
    editActivity: "Editar Actividad",
    viewActivity: "Ver Actividad",
    createActivityDescription: "Crea una nueva actividad completando el formulario a continuación.",
    editActivityDescription: "Edita los detalles de la actividad incluyendo tipo, fechas, horas, descripción y archivos adjuntos.",
    recentActivities: "Actividades Recientes",
    noActivitiesFound: "No se encontraron actividades",
    startAddingActivities: "Comienza agregando actividades para rastrear tu progreso",
    viewAll: "Ver Todas",
    
    // Activity types
    employment: "Empleo",
    workPrograms: "Programas de Trabajo",
    educationalPrograms: "Programas Educativos",
    communityService: "Servicio Comunitario",
    
    // Filter and view options
    allTypes: "Todos los Tipos",
    all: "Todos",
    list: "Lista",
    calendar: "Calendario",
    export: "Exportar",
    searchActivities: "Buscar actividades...",
    
    // Actions
    save: "Guardar",
    saving: "Guardando...",
    cancel: "Cancelar",
    delete: "Eliminar",
    deleting: "Eliminando...",
    saveActivity: "Guardar Actividad",
    
    // Messages
    success: "Éxito",
    error: "Error",
    fileTooLarge: "Archivo demasiado grande",
    fileRemoved: "Archivo eliminado",
    downloadFailed: "Descarga falló",
    attachmentDeletedSuccessfully: "Archivo adjunto eliminado exitosamente",
    failedToDeleteAttachment: "Error al eliminar archivo adjunto",
    unableToDeleteActivity: "No se pudo eliminar la actividad",
    unableToSaveActivity: "No se pudo guardar la actividad",
    
    // Activity form
    activityType: "Tipo de Actividad",
    description: "Descripción",
    describeActivity: "Describe tu actividad...",
    hours: "Horas",
    date: "Fecha",
    uploadFile: "Subir Archivo",
    addActivity: "Agregar Actividad",
    creating: "Creando...",
    
    // Sidebar
    textLogging: "Registro por Texto (Futuro)",
    sendActivitiesViaText: "Envía actividades por mensaje de texto",
    textTo: "Envía texto a:",
    formatExample: "Formato: [TIPO] [HORAS] [DESCRIPCIÓN]",
    typesExample: "Tipos: TRABAJO, EMPLEO, CAPACITACIÓN, VOLUNTARIADO",
    examples: "Ejemplos:",
    jobExample: "TRABAJO 2.5 Aplicé a la Empresa ABC",
    workExample: "EMPLEO 8 Turno en restaurante hoy",
    trainingExample: "CAPACITACIÓN 1.5 Tutorial de SQL en línea", 
    volunteerExample: "VOLUNTARIADO 3 Ayudé en el refugio",
    textHelp: "Envía 'AYUDA' para instrucciones",
    reports: "Reportes",
    generateReports: "Generar reportes de cumplimiento",
    monthlyReport: "Reporte",
    customRange: "Reportes de Actividades Anteriores",
    stateRequirements: "Requisitos del Estado",
    requirements: "Requisitos:",
    hoursPerMonth: "20 horas/mes mínimo",
    reportDeadline: "Reportar antes del día 15 de cada mes",
    jobSearchCount: "Las actividades de búsqueda de trabajo cuentan",
    viewFullRequirements: "Ver Requisitos Completos (Futuro)",
    notifications: "Notificaciones",
    deadlineReminder: "Recordatorio de Fecha Límite",
    reportDueIn: "Reporte vence en 12 días",
    goalProgress: "Progreso de Objetivos",
    percentComplete: "90% de las horas mensuales completadas",
    viewAllNotifications: "Ver Todas las Notificaciones"
  }
};

export function useLanguage(userPreferredLanguage?: string) {
  const [currentLanguage, setCurrentLanguage] = useState<string>("en");

  // Load language preference from user profile first, then localStorage on mount
  useEffect(() => {
    if (userPreferredLanguage && (userPreferredLanguage === "en" || userPreferredLanguage === "es")) {
      setCurrentLanguage(userPreferredLanguage);
      localStorage.setItem("preferredLanguage", userPreferredLanguage);
    } else {
      const savedLanguage = localStorage.getItem("preferredLanguage");
      if (savedLanguage && (savedLanguage === "en" || savedLanguage === "es")) {
        setCurrentLanguage(savedLanguage);
      }
    }
  }, [userPreferredLanguage]);

  // Save language preference to localStorage when changed and force re-render
  const changeLanguage = (language: string) => {
    if (language !== currentLanguage) {
      setCurrentLanguage(language);
      localStorage.setItem("preferredLanguage", language);
      // Force a re-render by updating the state
      setTimeout(() => {
        setCurrentLanguage(language);
      }, 0);
    }
  };

  // Get translation for a key
  const t = (key: string): string => {
    const translation = translations[currentLanguage as keyof typeof translations];
    return translation[key as keyof typeof translation] || key;
  };

  return {
    currentLanguage,
    changeLanguage,
    t
  };
}