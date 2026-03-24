-- Notification Templates Seed Data
-- Creates 32 default templates (16 types × 2 languages: English and Spanish)
-- Uses UPSERT pattern to ensure templates exist without duplicates
-- Deployed automatically on application startup

-- Email Verification (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'email_verification', 'email', 'en', 'Default',
  'Welcome to Medicaid Keeper - Activate Your Account',
  '<p>Hello {{firstName}},</p>
<p>Welcome to Medicaid Keeper! Please verify your email address to activate your account.</p>
<p><a href="{{verificationLink}}" style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Verify Email Address</a></p>
<p>Or copy and paste this link into your browser: <br>{{verificationLink}}</p>
<p>This link will expire in {{expiryHours}} hours.</p>
<p>If you did not create this account, please ignore this email.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

Welcome to Medicaid Keeper! Please verify your email address to activate your account.

Click here to verify: {{verificationLink}}

This link will expire in {{expiryHours}} hours.

If you did not create this account, please ignore this email.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Email Verification (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'email_verification', 'email', 'es', 'Default',
  'Bienvenido a Medicaid Keeper - Active su Cuenta',
  '<p>Hola {{firstName}},</p>
<p>¡Bienvenido a Medicaid Keeper! Por favor verifique su dirección de correo electrónico para activar su cuenta.</p>
<p><a href="{{verificationLink}}" style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Verificar Correo Electrónico</a></p>
<p>O copie y pegue este enlace en su navegador: <br>{{verificationLink}}</p>
<p>Este enlace expirará en {{expiryHours}} horas.</p>
<p>Si no creó esta cuenta, ignore este correo electrónico.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

¡Bienvenido a Medicaid Keeper! Por favor verifique su dirección de correo electrónico para activar su cuenta.

Haga clic aquí para verificar: {{verificationLink}}

Este enlace expirará en {{expiryHours}} horas.

Si no creó esta cuenta, ignore este correo electrónico.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Password Reset (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'password_reset', 'email', 'en', 'Default',
  'Reset Your Medicaid Keeper Password',
  '<p>Hello {{firstName}},</p>
<p>We received a request to reset your password. Click the button below to create a new password:</p>
<p><a href="{{resetLink}}" style="background-color: #2196F3; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Reset Password</a></p>
<p>Or copy and paste this link into your browser: <br>{{resetLink}}</p>
<p>This link will expire in {{expiryHours}} hour(s).</p>
<p>If you did not request a password reset, please ignore this email or contact support if you have concerns.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

We received a request to reset your password. Click the link below to create a new password:

{{resetLink}}

This link will expire in {{expiryHours}} hour(s).

If you did not request a password reset, please ignore this email or contact support if you have concerns.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Password Reset (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'password_reset', 'email', 'es', 'Default',
  'Restablezca su Contraseña de Medicaid Keeper',
  '<p>Hola {{firstName}},</p>
<p>Recibimos una solicitud para restablecer su contraseña. Haga clic en el botón a continuación para crear una nueva contraseña:</p>
<p><a href="{{resetLink}}" style="background-color: #2196F3; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Restablecer Contraseña</a></p>
<p>O copie y pegue este enlace en su navegador: <br>{{resetLink}}</p>
<p>Este enlace expirará en {{expiryHours}} hora(s).</p>
<p>Si no solicitó restablecer la contraseña, ignore este correo electrónico o comuníquese con soporte si tiene inquietudes.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Recibimos una solicitud para restablecer su contraseña. Haga clic en el enlace a continuación para crear una nueva contraseña:

{{resetLink}}

Este enlace expirará en {{expiryHours}} hora(s).

Si no solicitó restablecer la contraseña, ignore este correo electrónico o comuníquese con soporte si tiene inquietudes.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Exemption Approved (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'exemption_approved', 'email', 'en', 'Default',
  'Your Medicaid Exemption Has Been Approved',
  '<p>Hello {{firstName}},</p>
<p>Good news! Your exemption request for <strong>{{exemptionType}}</strong> has been approved.</p>
<p><strong>Exemption Details:</strong></p>
<ul>
  <li>Type: {{exemptionType}}</li>
  <li>Start Date: {{startDate}}</li>
  <li>End Date: {{endDate}}</li>
  <li>Duration: {{durationMonths}} months</li>
</ul>
<p>During this period, you are exempt from work hour requirements. We will send you a reminder before your exemption expires.</p>
<p>If you have any questions, please contact your case worker.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

Good news! Your exemption request for {{exemptionType}} has been approved.

Exemption Details:
- Type: {{exemptionType}}
- Start Date: {{startDate}}
- End Date: {{endDate}}
- Duration: {{durationMonths}} months

During this period, you are exempt from work hour requirements. We will send you a reminder before your exemption expires.

If you have any questions, please contact your case worker.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Exemption Approved (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'exemption_approved', 'email', 'es', 'Default',
  'Su Exención de Medicaid Ha Sido Aprobada',
  '<p>Hola {{firstName}},</p>
<p>¡Buenas noticias! Su solicitud de exención para <strong>{{exemptionType}}</strong> ha sido aprobada.</p>
<p><strong>Detalles de la Exención:</strong></p>
<ul>
  <li>Tipo: {{exemptionType}}</li>
  <li>Fecha de Inicio: {{startDate}}</li>
  <li>Fecha de Finalización: {{endDate}}</li>
  <li>Duración: {{durationMonths}} meses</li>
</ul>
<p>Durante este período, está exento de los requisitos de horas de trabajo. Le enviaremos un recordatorio antes de que expire su exención.</p>
<p>Si tiene alguna pregunta, comuníquese con su trabajador social.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

¡Buenas noticias! Su solicitud de exención para {{exemptionType}} ha sido aprobada.

Detalles de la Exención:
- Tipo: {{exemptionType}}
- Fecha de Inicio: {{startDate}}
- Fecha de Finalización: {{endDate}}
- Duración: {{durationMonths}} meses

Durante este período, está exento de los requisitos de horas de trabajo. Le enviaremos un recordatorio antes de que expire su exención.

Si tiene alguna pregunta, comuníquese con su trabajador social.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Continue with remaining templates (exemption_denied, exemption_expiring, compliance_reminder, etc.)
-- Due to length, showing pattern for remaining templates

-- Exemption Denied (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'exemption_denied', 'email', 'en', 'Default',
  'Medicaid Exemption Request - Decision Required',
  '<p>Hello {{firstName}},</p>
<p>We have reviewed your exemption request for <strong>{{exemptionType}}</strong>.</p>
<p>Unfortunately, we are unable to approve your request at this time for the following reason:</p>
<p><em>{{denialReason}}</em></p>
<p>You may resubmit your application with additional documentation or contact your case worker for guidance.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

We have reviewed your exemption request for {{exemptionType}}.

Unfortunately, we are unable to approve your request at this time for the following reason:

{{denialReason}}

You may resubmit your application with additional documentation or contact your case worker for guidance.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Exemption Denied (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'exemption_denied', 'email', 'es', 'Default',
  'Solicitud de Exención de Medicaid - Se Requiere Decisión',
  '<p>Hola {{firstName}},</p>
<p>Hemos revisado su solicitud de exención para <strong>{{exemptionType}}</strong>.</p>
<p>Desafortunadamente, no podemos aprobar su solicitud en este momento por la siguiente razón:</p>
<p><em>{{denialReason}}</em></p>
<p>Puede volver a enviar su solicitud con documentación adicional o comunicarse con su trabajador social para obtener orientación.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Hemos revisado su solicitud de exención para {{exemptionType}}.

Desafortunadamente, no podemos aprobar su solicitud en este momento por la siguiente razón:

{{denialReason}}

Puede volver a enviar su solicitud con documentación adicional o comunicarse con su trabajador social para obtener orientación.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Exemption Expiring (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'exemption_expiring', 'email', 'en', 'Default',
  'Your Medicaid Exemption is Expiring Soon',
  '<p>Hello {{firstName}},</p>
<p>This is a reminder that your <strong>{{exemptionType}}</strong> exemption will expire on <strong>{{expiryDate}}</strong> ({{daysRemaining}} days from now).</p>
<p>After this date, you will need to resume meeting your monthly work hour requirements unless you apply for a new exemption.</p>
<p>If you need to renew your exemption or have questions, please contact your case worker as soon as possible.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

This is a reminder that your {{exemptionType}} exemption will expire on {{expiryDate}} ({{daysRemaining}} days from now).

After this date, you will need to resume meeting your monthly work hour requirements unless you apply for a new exemption.

If you need to renew your exemption or have questions, please contact your case worker as soon as possible.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Exemption Expiring (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'exemption_expiring', 'email', 'es', 'Default',
  'Su Exención de Medicaid Está Por Expirar',
  '<p>Hola {{firstName}},</p>
<p>Este es un recordatorio de que su exención de <strong>{{exemptionType}}</strong> expirará el <strong>{{expiryDate}}</strong> ({{daysRemaining}} días a partir de ahora).</p>
<p>Después de esta fecha, deberá reanudar el cumplimiento de sus requisitos de horas de trabajo mensuales a menos que solicite una nueva exención.</p>
<p>Si necesita renovar su exención o tiene preguntas, comuníquese con su trabajador social lo antes posible.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Este es un recordatorio de que su exención de {{exemptionType}} expirará el {{expiryDate}} ({{daysRemaining}} días a partir de ahora).

Después de esta fecha, deberá reanudar el cumplimiento de sus requisitos de horas de trabajo mensuales a menos que solicite una nueva exención.

Si necesita renovar su exención o tiene preguntas, comuníquese con su trabajador social lo antes posible.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Compliance Reminder (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'compliance_reminder', 'email', 'en', 'Default',
  'Medicaid Compliance Reminder - Action Required',
  '<p>Hello {{firstName}},</p>
<p>This is a reminder about your monthly work hour requirements.</p>
<p><strong>Your Progress This Month:</strong></p>
<ul>
  <li>Hours Completed: {{currentHours}}</li>
  <li>Required Hours: {{requiredHours}}</li>
  <li>Remaining Hours: {{hoursRemaining}}</li>
  <li>Days Left: {{daysRemaining}}</li>
</ul>
<p>Please log your remaining hours to stay compliant with Medicaid work requirements.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

This is a reminder about your monthly work hour requirements.

Your Progress This Month:
- Hours Completed: {{currentHours}}
- Required Hours: {{requiredHours}}
- Remaining Hours: {{hoursRemaining}}
- Days Left: {{daysRemaining}}

Please log your remaining hours to stay compliant with Medicaid work requirements.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Compliance Reminder (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'compliance_reminder', 'email', 'es', 'Default',
  'Recordatorio de Cumplimiento de Medicaid - Se Requiere Acción',
  '<p>Hola {{firstName}},</p>
<p>Este es un recordatorio sobre sus requisitos de horas de trabajo mensuales.</p>
<p><strong>Su Progreso Este Mes:</strong></p>
<ul>
  <li>Horas Completadas: {{currentHours}}</li>
  <li>Horas Requeridas: {{requiredHours}}</li>
  <li>Horas Restantes: {{hoursRemaining}}</li>
  <li>Días Restantes: {{daysRemaining}}</li>
</ul>
<p>Registre sus horas restantes para cumplir con los requisitos de trabajo de Medicaid.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Este es un recordatorio sobre sus requisitos de horas de trabajo mensuales.

Su Progreso Este Mes:
- Horas Completadas: {{currentHours}}
- Horas Requeridas: {{requiredHours}}
- Horas Restantes: {{hoursRemaining}}
- Días Restantes: {{daysRemaining}}

Registre sus horas restantes para cumplir con los requisitos de trabajo de Medicaid.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Activity Logged (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'activity_logged', 'email', 'en', 'Default',
  'Activity Successfully Logged - Medicaid Keeper',
  '<p>Hello {{firstName}},</p>
<p>Your activity has been successfully logged:</p>
<p><strong>Activity Details:</strong></p>
<ul>
  <li>Type: {{activityType}}</li>
  <li>Hours: {{hours}}</li>
  <li>Date: {{date}}</li>
</ul>
<p>Your new monthly total is <strong>{{newTotal}} hours</strong>.</p>
<p>Thank you for staying compliant!</p>
<p>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

Your activity has been successfully logged:

Activity Details:
- Type: {{activityType}}
- Hours: {{hours}}
- Date: {{date}}

Your new monthly total is {{newTotal}} hours.

Thank you for staying compliant!

Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Activity Logged (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'activity_logged', 'email', 'es', 'Default',
  'Actividad Registrada Exitosamente - Medicaid Keeper',
  '<p>Hola {{firstName}},</p>
<p>Su actividad ha sido registrada exitosamente:</p>
<p><strong>Detalles de la Actividad:</strong></p>
<ul>
  <li>Tipo: {{activityType}}</li>
  <li>Horas: {{hours}}</li>
  <li>Fecha: {{date}}</li>
</ul>
<p>Su nuevo total mensual es <strong>{{newTotal}} horas</strong>.</p>
<p>¡Gracias por mantenerse en cumplimiento!</p>
<p>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Su actividad ha sido registrada exitosamente:

Detalles de la Actividad:
- Tipo: {{activityType}}
- Horas: {{hours}}
- Fecha: {{date}}

Su nuevo total mensual es {{newTotal}} horas.

¡Gracias por mantenerse en cumplimiento!

Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Redetermination Due (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'redetermination_due', 'email', 'en', 'Default',
  'Medicaid Redetermination Due - Action Required',
  '<p>Hello {{firstName}},</p>
<p>Your 6-month Medicaid eligibility review (redetermination) is due on <strong>{{dueDate}}</strong> ({{daysRemaining}} days from now).</p>
<p>To continue receiving benefits, please complete your redetermination:</p>
<p><a href="{{formLink}}" style="background-color: #FF9800; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Complete Redetermination</a></p>
<p>If you have questions, please contact your case worker.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

Your 6-month Medicaid eligibility review (redetermination) is due on {{dueDate}} ({{daysRemaining}} days from now).

To continue receiving benefits, please complete your redetermination at:
{{formLink}}

If you have questions, please contact your case worker.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Redetermination Due (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'redetermination_due', 'email', 'es', 'Default',
  'Redeterminación de Medicaid Vence - Se Requiere Acción',
  '<p>Hola {{firstName}},</p>
<p>Su revisión de elegibilidad de Medicaid de 6 meses (redeterminación) vence el <strong>{{dueDate}}</strong> ({{daysRemaining}} días a partir de ahora).</p>
<p>Para continuar recibiendo beneficios, complete su redeterminación:</p>
<p><a href="{{formLink}}" style="background-color: #FF9800; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Completar Redeterminación</a></p>
<p>Si tiene preguntas, comuníquese con su trabajador social.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Su revisión de elegibilidad de Medicaid de 6 meses (redeterminación) vence el {{dueDate}} ({{daysRemaining}} días a partir de ahora).

Para continuar recibiendo beneficios, complete su redeterminación en:
{{formLink}}

Si tiene preguntas, comuníquese con su trabajador social.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Redetermination Approved (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'redetermination_approved', 'email', 'en', 'Default',
  'Your Medicaid Redetermination Has Been Approved',
  '<p>Hello {{firstName}},</p>
<p>Good news! Your 6-month redetermination has been approved on {{approvalDate}}.</p>
<p>Your Medicaid benefits will continue without interruption.</p>
<p>Your next redetermination review is scheduled for <strong>{{nextReviewDate}}</strong>. We will send you a reminder before that date.</p>
<p>Thank you for your continued compliance.</p>
<p>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

Good news! Your 6-month redetermination has been approved on {{approvalDate}}.

Your Medicaid benefits will continue without interruption.

Your next redetermination review is scheduled for {{nextReviewDate}}. We will send you a reminder before that date.

Thank you for your continued compliance.

Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Redetermination Approved (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'redetermination_approved', 'email', 'es', 'Default',
  'Su Redeterminación de Medicaid Ha Sido Aprobada',
  '<p>Hola {{firstName}},</p>
<p>¡Buenas noticias! Su redeterminación de 6 meses ha sido aprobada el {{approvalDate}}.</p>
<p>Sus beneficios de Medicaid continuarán sin interrupción.</p>
<p>Su próxima revisión de redeterminación está programada para <strong>{{nextReviewDate}}</strong>. Le enviaremos un recordatorio antes de esa fecha.</p>
<p>Gracias por su cumplimiento continuo.</p>
<p>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

¡Buenas noticias! Su redeterminación de 6 meses ha sido aprobada el {{approvalDate}}.

Sus beneficios de Medicaid continuarán sin interrupción.

Su próxima revisión de redeterminación está programada para {{nextReviewDate}}. Le enviaremos un recordatorio antes de esa fecha.

Gracias por su cumplimiento continuo.

Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Redetermination Flagged (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'redetermination_flagged', 'email', 'en', 'Default',
  'Medicaid Redetermination Requires Additional Review',
  '<p>Hello {{firstName}},</p>
<p>Your redetermination has been flagged for additional review for the following reason:</p>
<p><em>{{flagReason}}</em></p>
<p>A case worker will contact you soon to discuss next steps. In the meantime, please contact us at {{contactEmail}} if you have questions.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

Your redetermination has been flagged for additional review for the following reason:

{{flagReason}}

A case worker will contact you soon to discuss next steps. In the meantime, please contact us at {{contactEmail}} if you have questions.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Redetermination Flagged (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'redetermination_flagged', 'email', 'es', 'Default',
  'La Redeterminación de Medicaid Requiere Revisión Adicional',
  '<p>Hola {{firstName}},</p>
<p>Su redeterminación ha sido marcada para revisión adicional por la siguiente razón:</p>
<p><em>{{flagReason}}</em></p>
<p>Un trabajador social se comunicará con usted pronto para discutir los próximos pasos. Mientras tanto, comuníquese con nosotros en {{contactEmail}} si tiene preguntas.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Su redeterminación ha sido marcada para revisión adicional por la siguiente razón:

{{flagReason}}

Un trabajador social se comunicará con usted pronto para discutir los próximos pasos. Mientras tanto, comuníquese con nosotros en {{contactEmail}} si tiene preguntas.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Batch Import Complete (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'batch_import_complete', 'email', 'en', 'Default',
  'Batch Import Completed Successfully',
  '<p>Hello {{adminName}},</p>
<p>Your batch import has completed successfully!</p>
<p><strong>Import Summary:</strong></p>
<ul>
  <li>File: {{fileName}}</li>
  <li>Records Imported: {{recordsImported}}</li>
  <li>Completed: {{importDate}}</li>
</ul>
<p>All records have been processed and are now available in the system.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{adminName}},

Your batch import has completed successfully!

Import Summary:
- File: {{fileName}}
- Records Imported: {{recordsImported}}
- Completed: {{importDate}}

All records have been processed and are now available in the system.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Batch Import Complete (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'batch_import_complete', 'email', 'es', 'Default',
  'Importación por Lotes Completada Exitosamente',
  '<p>Hola {{adminName}},</p>
<p>¡Su importación por lotes se ha completado exitosamente!</p>
<p><strong>Resumen de Importación:</strong></p>
<ul>
  <li>Archivo: {{fileName}}</li>
  <li>Registros Importados: {{recordsImported}}</li>
  <li>Completado: {{importDate}}</li>
</ul>
<p>Todos los registros han sido procesados y ahora están disponibles en el sistema.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{adminName}},

¡Su importación por lotes se ha completado exitosamente!

Resumen de Importación:
- Archivo: {{fileName}}
- Registros Importados: {{recordsImported}}
- Completado: {{importDate}}

Todos los registros han sido procesados y ahora están disponibles en el sistema.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Batch Import Failed (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'batch_import_failed', 'email', 'en', 'Default',
  'Batch Import Failed - Action Required',
  '<p>Hello {{adminName}},</p>
<p>Your batch import encountered errors and could not be completed.</p>
<p><strong>Error Details:</strong></p>
<ul>
  <li>File: {{fileName}}</li>
  <li>Errors Found: {{errorCount}}</li>
  <li>Issue: {{errorSummary}}</li>
</ul>
<p>Please correct the errors and try uploading again. If you need assistance, contact support.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{adminName}},

Your batch import encountered errors and could not be completed.

Error Details:
- File: {{fileName}}
- Errors Found: {{errorCount}}
- Issue: {{errorSummary}}

Please correct the errors and try uploading again. If you need assistance, contact support.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Batch Import Failed (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'batch_import_failed', 'email', 'es', 'Default',
  'Error en Importación por Lotes - Se Requiere Acción',
  '<p>Hola {{adminName}},</p>
<p>Su importación por lotes encontró errores y no pudo completarse.</p>
<p><strong>Detalles del Error:</strong></p>
<ul>
  <li>Archivo: {{fileName}}</li>
  <li>Errores Encontrados: {{errorCount}}</li>
  <li>Problema: {{errorSummary}}</li>
</ul>
<p>Corrija los errores e intente cargar nuevamente. Si necesita ayuda, comuníquese con soporte.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{adminName}},

Su importación por lotes encontró errores y no pudo completarse.

Detalles del Error:
- Archivo: {{fileName}}
- Errores Encontrados: {{errorCount}}
- Problema: {{errorSummary}}

Corrija los errores e intente cargar nuevamente. Si necesita ayuda, comuníquese con soporte.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Account Created (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'account_created', 'email', 'en', 'Default',
  'Your Medicaid Keeper Account Has Been Created',
  '<p>Hello {{firstName}},</p>
<p>An account has been created for you on Medicaid Keeper.</p>
<p><strong>Login Details:</strong></p>
<ul>
  <li>Username: {{username}}</li>
  <li>Temporary Password: {{tempPassword}}</li>
</ul>
<p><a href="{{loginLink}}" style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Log In Now</a></p>
<p><strong>Important:</strong> Please change your password after logging in for the first time.</p>
<p>Thank you,<br>Medicaid Keeper Team</p>',
  'Hello {{firstName}},

An account has been created for you on Medicaid Keeper.

Login Details:
- Username: {{username}}
- Temporary Password: {{tempPassword}}

Log in here: {{loginLink}}

Important: Please change your password after logging in for the first time.

Thank you,
Medicaid Keeper Team',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- Account Created (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  subject, body_html, body_text, is_active
) VALUES (
  'account_created', 'email', 'es', 'Default',
  'Su Cuenta de Medicaid Keeper Ha Sido Creada',
  '<p>Hola {{firstName}},</p>
<p>Se ha creado una cuenta para usted en Medicaid Keeper.</p>
<p><strong>Detalles de Inicio de Sesión:</strong></p>
<ul>
  <li>Nombre de Usuario: {{username}}</li>
  <li>Contraseña Temporal: {{tempPassword}}</li>
</ul>
<p><a href="{{loginLink}}" style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; display: inline-block; border-radius: 4px;">Iniciar Sesión Ahora</a></p>
<p><strong>Importante:</strong> Cambie su contraseña después de iniciar sesión por primera vez.</p>
<p>Gracias,<br>Equipo de Medicaid Keeper</p>',
  'Hola {{firstName}},

Se ha creado una cuenta para usted en Medicaid Keeper.

Detalles de Inicio de Sesión:
- Nombre de Usuario: {{username}}
- Contraseña Temporal: {{tempPassword}}

Inicie sesión aquí: {{loginLink}}

Importante: Cambie su contraseña después de iniciar sesión por primera vez.

Gracias,
Equipo de Medicaid Keeper',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- SMS Activity Confirmation (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  body_text_short, body_text_long, is_active
) VALUES (
  'sms_activity_confirmation', 'sms', 'en', 'Default',
  'Medicaid Keeper: {{hours}}hrs {{activityType}} logged for {{date}}. Month total: {{newTotal}}hrs',
  'Medicaid Keeper Activity Confirmed: You logged {{hours}} hours of {{activityType}} on {{date}}. Your new monthly total is {{newTotal}} hours. Thank you for staying compliant!',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- SMS Activity Confirmation (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  body_text_short, body_text_long, is_active
) VALUES (
  'sms_activity_confirmation', 'sms', 'es', 'Default',
  'Medicaid Keeper: {{hours}}hrs {{activityType}} registradas {{date}}. Total mes: {{newTotal}}hrs',
  'Medicaid Keeper Actividad Confirmada: Registró {{hours}} horas de {{activityType}} el {{date}}. Su nuevo total mensual es {{newTotal}} horas. ¡Gracias por mantenerse en cumplimiento!',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- SMS Compliance Alert (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  body_text_short, body_text_long, is_active
) VALUES (
  'sms_compliance_alert', 'sms', 'en', 'Default',
  'Medicaid Alert {{firstName}}: {{hoursRemaining}}hrs needed in {{daysRemaining}} days. Log hours now!',
  'Medicaid Keeper Alert: Hi {{firstName}}, you need {{hoursRemaining}} more hours in the next {{daysRemaining}} days to stay compliant. Please log your activities as soon as possible.',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- SMS Compliance Alert (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  body_text_short, body_text_long, is_active
) VALUES (
  'sms_compliance_alert', 'sms', 'es', 'Default',
  'Alerta Medicaid {{firstName}}: Necesita {{hoursRemaining}}hrs en {{daysRemaining}} días. ¡Registre ahora!',
  'Alerta Medicaid Keeper: Hola {{firstName}}, necesita {{hoursRemaining}} horas más en los próximos {{daysRemaining}} días para cumplir. Registre sus actividades lo antes posible.',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- SMS Exemption Update (English)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  body_text_short, body_text_long, is_active
) VALUES (
  'sms_exemption_update', 'sms', 'en', 'Default',
  'Medicaid Keeper: {{firstName}}, exemption {{exemptionType}} {{status}}. Check email for details.',
  'Medicaid Keeper: Hi {{firstName}}, your exemption for {{exemptionType}} has been {{status}}. Please check your email for complete details and next steps.',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;

-- SMS Exemption Update (Spanish)
INSERT INTO notification_templates (
  template_type, channel, language, state_code,
  body_text_short, body_text_long, is_active
) VALUES (
  'sms_exemption_update', 'sms', 'es', 'Default',
  'Medicaid Keeper: {{firstName}}, exención {{exemptionType}} {{status}}. Revise email para detalles.',
  'Medicaid Keeper: Hola {{firstName}}, su exención para {{exemptionType}} ha sido {{status}}. Revise su correo electrónico para detalles completos y próximos pasos.',
  true
) ON CONFLICT (template_type, channel, language, state_code) DO NOTHING;
