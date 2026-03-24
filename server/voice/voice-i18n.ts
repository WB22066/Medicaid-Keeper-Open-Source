import { appConfig } from '../config/app-config';

export interface VoiceLanguageConfig {
  twilioVoice: string;
  twilioLanguage: string;
  speechLanguage: string;
  prompts: VoicePrompts;
}

export interface VoicePrompts {
  helloName: (firstName: string) => string;
  greetingWithStatus: (firstName: string, statusPart: string) => string;
  statusExemption: (exemptionName: string) => string;
  statusHoursLogged: (hours: number) => string;
  statusNoHours: string;
  goAhead: string;
  didntHearGoodbye: string;
  stillThere: string;
  unrecognizedCaller: string;
  listeningPrompt: string;
  couldNotUnderstand: string;
  heresWhatIHeard: string;
  confirmPrompt: string;
  didntHearResponse: string;
  activitySaved: string;
  retryPrompt: string;
  genericError: string;
  maxAttemptsError: string;
  saveError: string;
  confirmAppend: string;
  typeLabels: Record<string, string>;
  at: string;
  hours: string;
  from: string;
  to: string;
  on: string;
  unclearDetails: string;
  smsLogged: (summary: string) => string;
  smsAttachPrompt: string;
  smsReviewLink: string;
  smsRegistration: string;
  newMessageAlert: (exemptionCount: number, redeterminationCount: number) => string;
  menuIntro: string;
  menuPress1Activity: string;
  menuPress2Exemptions: (count: number) => string;
  menuPress3Redeterminations: (count: number) => string;
  messageFrom: (authorName: string) => string;
  messageReplyPrompt: string;
  replyConfirmHeard: string;
  replyConfirmSend: string;
  replyRetry: string;
  messageReplySaved: string;
  messageNextOrMenu: string;
  noMoreMessages: string;
  backToMenu: string;
  demoOffer: string;
  demoExample: string;
  demoListening: string;
  demoConfirmed: string;
  demoRetry: string;
  demoGoodbye: string;
  smsDemoResult: (summary: string) => string;
}

const enPrompts: VoicePrompts = {
  helloName: (firstName) => `Hello ${firstName}!`,
  greetingWithStatus: (firstName, statusPart) =>
    `Hello ${firstName}! Press 1 anytime to log an activity.${statusPart} You can also just tell me what you'd like to report. For example, you can say, I worked 8 hours at a warehouse on Monday.`,
  statusExemption: (name) => ` You currently have an active ${name} exemption.`,
  statusHoursLogged: (hours) => ` You have logged ${hours} hours so far this month.`,
  statusNoHours: ` You have no hours logged this month yet.`,
  goAhead: "Go ahead, I'm listening.",
  didntHearGoodbye: "I didn't hear anything. Goodbye.",
  stillThere: "Are you still there? Say yes or press any key if you need more time.",
  unrecognizedCaller: `Welcome to ${appConfig.name}. I'm sorry, but I wasn't able to find your phone number in our records. We'll send you a text message with a link to register your account.`,
  listeningPrompt: "Go ahead, tell me what activity you'd like to log.",
  couldNotUnderstand: "I'm sorry, I couldn't understand the activity details. Let's try again. Please include the type of activity, how many hours, and the date. Or press 1 to start over.",
  heresWhatIHeard: "Here's what I heard.",
  confirmPrompt: "Is that correct? Say yes to save, or no to try again.",
  didntHearResponse: "I didn't hear a response. Goodbye.",
  activitySaved: `Your activity has been saved. Thank you for using ${appConfig.name}. Goodbye!`,
  retryPrompt: "No problem. Let's try again. Please describe the activity you'd like to log. Or press 1 to start fresh.",
  genericError: "Sorry, something went wrong. Please try calling again later.",
  maxAttemptsError: "I'm having trouble getting the details right. Please try calling again or log your activity online. Goodbye.",
  saveError: "Sorry, I couldn't save your activity. Please try again later.",
  confirmAppend: " Please say yes or no.",
  typeLabels: {
    employment: "Employment",
    "work-programs": "Work Program",
    "educational-programs": "Educational Program",
    "community-service": "Community Service",
  },
  at: "at",
  hours: "hours",
  from: "from",
  to: "to",
  on: "on",
  unclearDetails: "an activity with unclear details.",
  smsLogged: (summary) => `${appConfig.name}: Logged ${summary}.`,
  smsAttachPrompt: "Reply ATTACH to send a photo or PDF as documentation for this activity.",
  smsReviewLink: `Log in to review or edit: ${appConfig.url}`,
  smsRegistration: `${appConfig.name}: We couldn't find your phone number in our records. Please register your account here: ${appConfig.url}/register\n\nOnce registered, add your phone number to your profile so we can identify you on future calls.`,
  newMessageAlert: (exemptionCount, redeterminationCount) => {
    const parts: string[] = [];
    if (exemptionCount > 0) {
      parts.push(`${exemptionCount} new exemption ${exemptionCount === 1 ? "message" : "messages"}`);
    }
    if (redeterminationCount > 0) {
      parts.push(`${redeterminationCount} new redetermination ${redeterminationCount === 1 ? "message" : "messages"}`);
    }
    if (parts.length === 0) return "";
    return `Important: You have ${parts.join(" and ")}.`;
  },
  menuIntro: "Here are your options.",
  menuPress1Activity: "Press 1 to log an activity.",
  menuPress2Exemptions: (count) => `Press 2 to hear your ${count} new exemption ${count === 1 ? "message" : "messages"}.`,
  menuPress3Redeterminations: (count) => `Press 3 to hear your ${count} new redetermination ${count === 1 ? "message" : "messages"}.`,
  messageFrom: (authorName) => `Message from ${authorName}:`,
  messageReplyPrompt: "Would you like to reply? Say yes to reply, or no to continue.",
  replyConfirmHeard: "Here's what I heard:",
  replyConfirmSend: "Would you like to send this reply? Say yes to send, or no to try again.",
  replyRetry: "Let's try again. Please say your reply.",
  messageReplySaved: "Your reply has been sent.",
  messageNextOrMenu: "Press 1 to hear the next message, or press 9 to go back to the main menu.",
  noMoreMessages: "That was your last message.",
  backToMenu: "Returning to the main menu.",
  demoOffer: "Before you go, would you like to try a quick demo of how the system works? Say yes to try it out, or no to hang up.",
  demoExample: "Great! Here's how it works. Just tell me about an activity, and I'll show you what gets recorded. For example, you could say: I volunteered at the food bank for 3 hours on Monday. Go ahead, tell me about an activity.",
  demoListening: "Go ahead, tell me about an activity you did.",
  demoConfirmed: "That's exactly what would be saved to your account if you were registered. We'll text you a summary now. Sign up to start tracking your activities for real! Goodbye!",
  demoRetry: "No problem. Let's try again. Tell me about an activity, like where you worked, for how many hours, and when.",
  demoGoodbye: "No problem! Remember, you can register anytime to start tracking your activities. Goodbye!",
  smsDemoResult: (summary) => `${appConfig.name} Demo: Here's what would have been saved to your account:\n\n${summary}\n\nSign up to start tracking your activities for real! ${appConfig.url}/register`,
};

const esPrompts: VoicePrompts = {
  helloName: (firstName) => `¡Hola ${firstName}!`,
  greetingWithStatus: (firstName, statusPart) =>
    `¡Hola ${firstName}! Presione 1 en cualquier momento para registrar una actividad.${statusPart} También puede simplemente decirme lo que desea reportar. Por ejemplo, puede decir, trabajé 8 horas en un almacén el lunes.`,
  statusExemption: (name) => ` Actualmente tiene una exención activa de ${name}.`,
  statusHoursLogged: (hours) => ` Ha registrado ${hours} horas este mes hasta ahora.`,
  statusNoHours: ` No tiene horas registradas este mes todavía.`,
  goAhead: "Adelante, lo escucho.",
  didntHearGoodbye: "No escuché nada. Adiós.",
  stillThere: "¿Sigue ahí? Diga sí o presione cualquier tecla si necesita más tiempo.",
  unrecognizedCaller: `Bienvenido a ${appConfig.name}. Lo siento, pero no pudimos encontrar su número de teléfono en nuestros registros. Le enviaremos un mensaje de texto con un enlace para registrar su cuenta.`,
  listeningPrompt: "Adelante, dígame qué actividad desea registrar.",
  couldNotUnderstand: "Lo siento, no pude entender los detalles de la actividad. Intentemos de nuevo. Por favor incluya el tipo de actividad, cuántas horas y la fecha. O presione 1 para comenzar de nuevo.",
  heresWhatIHeard: "Esto es lo que escuché.",
  confirmPrompt: "¿Es correcto? Diga sí para guardar, o no para intentar de nuevo.",
  didntHearResponse: "No escuché una respuesta. Adiós.",
  activitySaved: `Su actividad ha sido guardada. ¡Gracias por usar ${appConfig.name}! ¡Adiós!`,
  retryPrompt: "No hay problema. Intentemos de nuevo. Por favor describa la actividad que desea registrar. O presione 1 para comenzar de nuevo.",
  genericError: "Lo siento, algo salió mal. Por favor intente llamar de nuevo más tarde.",
  maxAttemptsError: "Tengo problemas para obtener los detalles correctos. Por favor intente llamar de nuevo o registre su actividad en línea. Adiós.",
  saveError: "Lo siento, no pude guardar su actividad. Por favor intente de nuevo más tarde.",
  confirmAppend: " Por favor diga sí o no.",
  typeLabels: {
    employment: "Empleo",
    "work-programs": "Programa de Trabajo",
    "educational-programs": "Programa Educativo",
    "community-service": "Servicio Comunitario",
  },
  at: "en",
  hours: "horas",
  from: "del",
  to: "al",
  on: "el",
  unclearDetails: "una actividad con detalles poco claros.",
  smsLogged: (summary) => `${appConfig.name}: Registrado ${summary}.`,
  smsAttachPrompt: "Responda ATTACH para enviar una foto o PDF como documentación de esta actividad.",
  smsReviewLink: `Inicie sesión para revisar o editar: ${appConfig.url}`,
  smsRegistration: `${appConfig.name}: No pudimos encontrar su número de teléfono en nuestros registros. Regístrese aquí: ${appConfig.url}/register\n\nUna vez registrado, agregue su número de teléfono a su perfil para que podamos identificarlo en futuras llamadas.`,
  newMessageAlert: (exemptionCount, redeterminationCount) => {
    const parts: string[] = [];
    if (exemptionCount > 0) {
      parts.push(`${exemptionCount} ${exemptionCount === 1 ? "nuevo mensaje de exención" : "nuevos mensajes de exención"}`);
    }
    if (redeterminationCount > 0) {
      parts.push(`${redeterminationCount} ${redeterminationCount === 1 ? "nuevo mensaje de redeterminación" : "nuevos mensajes de redeterminación"}`);
    }
    if (parts.length === 0) return "";
    return `Importante: Tiene ${parts.join(" y ")}.`;
  },
  menuIntro: "Estas son sus opciones.",
  menuPress1Activity: "Presione 1 para registrar una actividad.",
  menuPress2Exemptions: (count) => `Presione 2 para escuchar ${count === 1 ? "su" : "sus"} ${count} ${count === 1 ? "nuevo mensaje" : "nuevos mensajes"} sobre exenciones.`,
  menuPress3Redeterminations: (count) => `Presione 3 para escuchar ${count === 1 ? "su" : "sus"} ${count} ${count === 1 ? "nuevo mensaje" : "nuevos mensajes"} sobre redeterminación.`,
  messageFrom: (authorName) => `Mensaje de ${authorName}:`,
  messageReplyPrompt: "¿Desea responder? Diga sí para responder, o no para continuar.",
  replyConfirmHeard: "Esto es lo que escuché:",
  replyConfirmSend: "¿Desea enviar esta respuesta? Diga sí para enviar, o no para intentar de nuevo.",
  replyRetry: "Intentemos de nuevo. Por favor diga su respuesta.",
  messageReplySaved: "Su respuesta ha sido enviada.",
  messageNextOrMenu: "Presione 1 para escuchar el siguiente mensaje, o presione 9 para volver al menú principal.",
  noMoreMessages: "Ese fue su último mensaje.",
  backToMenu: "Volviendo al menú principal.",
  demoOffer: "Antes de irse, ¿le gustaría probar una demostración rápida de cómo funciona el sistema? Diga sí para probarlo, o no para colgar.",
  demoExample: "¡Excelente! Así es como funciona. Solo dígame sobre una actividad y le mostraré lo que se registraría. Por ejemplo, puede decir: Hice voluntariado en el banco de alimentos por 3 horas el lunes. Adelante, cuénteme sobre una actividad.",
  demoListening: "Adelante, cuénteme sobre una actividad que realizó.",
  demoConfirmed: "Eso es exactamente lo que se guardaría en su cuenta si estuviera registrado. Le enviaremos un resumen por mensaje de texto ahora. ¡Regístrese para comenzar a rastrear sus actividades! ¡Adiós!",
  demoRetry: "No hay problema. Intentemos de nuevo. Cuénteme sobre una actividad, como dónde trabajó, cuántas horas y cuándo.",
  demoGoodbye: "¡No hay problema! Recuerde que puede registrarse en cualquier momento para comenzar a rastrear sus actividades. ¡Adiós!",
  smsDemoResult: (summary) => `${appConfig.name} Demo: Esto es lo que se habría guardado en su cuenta:\n\n${summary}\n\n¡Regístrese para comenzar a rastrear sus actividades! ${appConfig.url}/register`,
};

const zhPrompts: VoicePrompts = {
  helloName: (firstName) => `你好 ${firstName}！`,
  greetingWithStatus: (firstName, statusPart) =>
    `你好 ${firstName}！随时按1来记录活动。${statusPart} 您也可以直接告诉我您想报告什么。例如，您可以说，我星期一在仓库工作了8个小时。`,
  statusExemption: (name) => ` 您目前有一个有效的${name}豁免。`,
  statusHoursLogged: (hours) => ` 您本月已记录了${hours}个小时。`,
  statusNoHours: ` 您本月还没有记录任何小时。`,
  goAhead: "请说，我在听。",
  didntHearGoodbye: "我没有听到任何内容。再见。",
  stillThere: "您还在吗？如果需要更多时间，请说是或按任意键。",
  unrecognizedCaller: `欢迎来到 ${appConfig.name}。很抱歉，我们在记录中找不到您的电话号码。我们会给您发送一条短信，附带注册账户的链接。`,
  listeningPrompt: "请告诉我您想记录什么活动。",
  couldNotUnderstand: "很抱歉，我无法理解活动的细节。让我们再试一次。请说明活动类型、小时数和日期。或者按1重新开始。",
  heresWhatIHeard: "以下是我听到的内容。",
  confirmPrompt: "这样对吗？说是来保存，或说不来重试。",
  didntHearResponse: "我没有听到回复。再见。",
  activitySaved: `您的活动已保存。感谢您使用 ${appConfig.name}！再见！`,
  retryPrompt: "没问题。让我们再试一次。请描述您想记录的活动。或者按1重新开始。",
  genericError: "很抱歉，出了点问题。请稍后再试。",
  maxAttemptsError: "我很难正确获取细节。请再次致电或在线记录您的活动。再见。",
  saveError: "很抱歉，我无法保存您的活动。请稍后再试。",
  confirmAppend: " 请说是或不是。",
  typeLabels: {
    employment: "就业",
    "work-programs": "工作计划",
    "educational-programs": "教育计划",
    "community-service": "社区服务",
  },
  at: "在",
  hours: "小时",
  from: "从",
  to: "到",
  on: "在",
  unclearDetails: "一项细节不清楚的活动。",
  smsLogged: (summary) => `${appConfig.name}: 已记录 ${summary}。`,
  smsAttachPrompt: "回复 ATTACH 发送照片或PDF作为此活动的文档。",
  smsReviewLink: `登录查看或编辑: ${appConfig.url}`,
  smsRegistration: `${appConfig.name}: 我们在记录中找不到您的电话号码。请在此注册: ${appConfig.url}/register\n\n注册后，请将您的电话号码添加到个人资料中，以便我们在未来的通话中识别您。`,
  newMessageAlert: (exemptionCount, redeterminationCount) => {
    const parts: string[] = [];
    if (exemptionCount > 0) {
      parts.push(`${exemptionCount}条新的豁免消息`);
    }
    if (redeterminationCount > 0) {
      parts.push(`${redeterminationCount}条新的重新认定消息`);
    }
    if (parts.length === 0) return "";
    return `重要提醒：您有${parts.join("和")}。`;
  },
  menuIntro: "以下是您的选项。",
  menuPress1Activity: "按1记录活动。",
  menuPress2Exemptions: (count) => `按2收听您的${count}条新豁免消息。`,
  menuPress3Redeterminations: (count) => `按3收听您的${count}条新重新认定消息。`,
  messageFrom: (authorName) => `来自${authorName}的消息：`,
  messageReplyPrompt: "您想回复吗？说是来回复，或说不来继续。",
  replyConfirmHeard: "以下是我听到的内容：",
  replyConfirmSend: "您要发送这条回复吗？说是来发送，或说不来重试。",
  replyRetry: "让我们再试一次。请说出您的回复。",
  messageReplySaved: "您的回复已发送。",
  messageNextOrMenu: "按1收听下一条消息，或按9返回主菜单。",
  noMoreMessages: "这是您的最后一条消息。",
  backToMenu: "返回主菜单。",
  demoOffer: "在您离开之前，您想试试系统的快速演示吗？说是来试试，或说不来挂断。",
  demoExample: "太好了！这是它的工作方式。只需告诉我一个活动，我会向您展示会记录什么。例如，您可以说：我星期一在食品银行做了3个小时的志愿者。请告诉我一个活动。",
  demoListening: "请告诉我您做了什么活动。",
  demoConfirmed: "如果您已注册，这正是会保存到您账户中的内容。我们现在会发送摘要给您。注册后即可开始追踪您的活动！再见！",
  demoRetry: "没问题。让我们再试一次。告诉我一个活动，比如您在哪里工作、工作了几个小时、什么时候。",
  demoGoodbye: "没问题！请记住，您可以随时注册开始追踪您的活动。再见！",
  smsDemoResult: (summary) => `${appConfig.name} 演示：以下是会保存到您账户的内容：\n\n${summary}\n\n注册开始追踪您的活动！${appConfig.url}/register`,
};

const viPrompts: VoicePrompts = {
  helloName: (firstName) => `Xin chào ${firstName}!`,
  greetingWithStatus: (firstName, statusPart) =>
    `Xin chào ${firstName}! Nhấn 1 bất cứ lúc nào để ghi nhận hoạt động.${statusPart} Bạn cũng có thể cho tôi biết bạn muốn báo cáo gì. Ví dụ, bạn có thể nói, tôi đã làm việc 8 giờ tại nhà kho vào thứ Hai.`,
  statusExemption: (name) => ` Bạn hiện có miễn trừ ${name} đang hoạt động.`,
  statusHoursLogged: (hours) => ` Bạn đã ghi nhận ${hours} giờ trong tháng này.`,
  statusNoHours: ` Bạn chưa ghi nhận giờ nào trong tháng này.`,
  goAhead: "Xin mời, tôi đang nghe.",
  didntHearGoodbye: "Tôi không nghe thấy gì. Tạm biệt.",
  stillThere: "Bạn vẫn ở đó chứ? Nói có hoặc nhấn bất kỳ phím nào nếu bạn cần thêm thời gian.",
  unrecognizedCaller: `Chào mừng đến với ${appConfig.name}. Xin lỗi, chúng tôi không tìm thấy số điện thoại của bạn trong hồ sơ. Chúng tôi sẽ gửi tin nhắn với liên kết đăng ký tài khoản.`,
  listeningPrompt: "Xin mời, hãy cho tôi biết hoạt động bạn muốn ghi nhận.",
  couldNotUnderstand: "Xin lỗi, tôi không hiểu chi tiết hoạt động. Hãy thử lại. Vui lòng cho biết loại hoạt động, số giờ và ngày. Hoặc nhấn 1 để bắt đầu lại.",
  heresWhatIHeard: "Đây là những gì tôi nghe được.",
  confirmPrompt: "Đúng không? Nói có để lưu, hoặc không để thử lại.",
  didntHearResponse: "Tôi không nghe thấy phản hồi. Tạm biệt.",
  activitySaved: `Hoạt động của bạn đã được lưu. Cảm ơn bạn đã sử dụng ${appConfig.name}! Tạm biệt!`,
  retryPrompt: "Không sao. Hãy thử lại. Vui lòng mô tả hoạt động bạn muốn ghi nhận. Hoặc nhấn 1 để bắt đầu lại.",
  genericError: "Xin lỗi, đã xảy ra lỗi. Vui lòng gọi lại sau.",
  maxAttemptsError: "Tôi gặp khó khăn trong việc xác nhận chi tiết. Vui lòng gọi lại hoặc ghi nhận hoạt động trực tuyến. Tạm biệt.",
  saveError: "Xin lỗi, tôi không thể lưu hoạt động của bạn. Vui lòng thử lại sau.",
  confirmAppend: " Vui lòng nói có hoặc không.",
  typeLabels: {
    employment: "Việc làm",
    "work-programs": "Chương trình Làm việc",
    "educational-programs": "Chương trình Giáo dục",
    "community-service": "Phục vụ Cộng đồng",
  },
  at: "tại",
  hours: "giờ",
  from: "từ",
  to: "đến",
  on: "vào",
  unclearDetails: "một hoạt động với chi tiết không rõ ràng.",
  smsLogged: (summary) => `${appConfig.name}: Đã ghi nhận ${summary}.`,
  smsAttachPrompt: "Trả lời ATTACH để gửi ảnh hoặc PDF làm tài liệu cho hoạt động này.",
  smsReviewLink: `Đăng nhập để xem hoặc chỉnh sửa: ${appConfig.url}`,
  smsRegistration: `${appConfig.name}: Chúng tôi không tìm thấy số điện thoại của bạn trong hồ sơ. Vui lòng đăng ký tại: ${appConfig.url}/register\n\nSau khi đăng ký, hãy thêm số điện thoại vào hồ sơ để chúng tôi nhận diện bạn trong các cuộc gọi sau.`,
  newMessageAlert: (exemptionCount, redeterminationCount) => {
    const parts: string[] = [];
    if (exemptionCount > 0) {
      parts.push(`${exemptionCount} tin nhắn mới về miễn trừ`);
    }
    if (redeterminationCount > 0) {
      parts.push(`${redeterminationCount} tin nhắn mới về tái xác định`);
    }
    if (parts.length === 0) return "";
    return `Quan trọng: Bạn có ${parts.join(" và ")}.`;
  },
  menuIntro: "Đây là các lựa chọn của bạn.",
  menuPress1Activity: "Nhấn 1 để ghi nhận hoạt động.",
  menuPress2Exemptions: (count) => `Nhấn 2 để nghe ${count} tin nhắn mới về miễn trừ.`,
  menuPress3Redeterminations: (count) => `Nhấn 3 để nghe ${count} tin nhắn mới về tái xác định.`,
  messageFrom: (authorName) => `Tin nhắn từ ${authorName}:`,
  messageReplyPrompt: "Bạn có muốn trả lời không? Nói có để trả lời, hoặc không để tiếp tục.",
  replyConfirmHeard: "Đây là những gì tôi nghe được:",
  replyConfirmSend: "Bạn có muốn gửi câu trả lời này không? Nói có để gửi, hoặc không để thử lại.",
  replyRetry: "Hãy thử lại. Vui lòng nói câu trả lời của bạn.",
  messageReplySaved: "Câu trả lời của bạn đã được gửi.",
  messageNextOrMenu: "Nhấn 1 để nghe tin nhắn tiếp theo, hoặc nhấn 9 để quay lại menu chính.",
  noMoreMessages: "Đó là tin nhắn cuối cùng của bạn.",
  backToMenu: "Quay lại menu chính.",
  demoOffer: "Trước khi đi, bạn có muốn thử bản demo nhanh của hệ thống không? Nói có để thử, hoặc không để kết thúc.",
  demoExample: "Tuyệt vời! Đây là cách hoạt động. Chỉ cần cho tôi biết về một hoạt động, và tôi sẽ cho bạn thấy những gì sẽ được ghi nhận. Ví dụ, bạn có thể nói: Tôi đã tình nguyện tại ngân hàng thực phẩm 3 giờ vào thứ Hai. Hãy cho tôi biết về một hoạt động.",
  demoListening: "Hãy cho tôi biết về một hoạt động bạn đã thực hiện.",
  demoConfirmed: "Đó chính xác là những gì sẽ được lưu vào tài khoản của bạn nếu bạn đã đăng ký. Chúng tôi sẽ gửi tin nhắn tóm tắt ngay bây giờ. Đăng ký để bắt đầu theo dõi hoạt động của bạn! Tạm biệt!",
  demoRetry: "Không sao. Hãy thử lại. Cho tôi biết về một hoạt động, như bạn làm việc ở đâu, bao nhiêu giờ và khi nào.",
  demoGoodbye: "Không sao! Hãy nhớ rằng bạn có thể đăng ký bất cứ lúc nào để bắt đầu theo dõi hoạt động. Tạm biệt!",
  smsDemoResult: (summary) => `${appConfig.name} Demo: Đây là những gì sẽ được lưu vào tài khoản của bạn:\n\n${summary}\n\nĐăng ký để bắt đầu theo dõi hoạt động! ${appConfig.url}/register`,
};

const VOICE_LANGUAGES: Record<string, VoiceLanguageConfig> = {
  en: {
    twilioVoice: "Google.en-US-Neural2-F",
    twilioLanguage: "en-US",
    speechLanguage: "en-US",
    prompts: enPrompts,
  },
  es: {
    twilioVoice: "Google.es-US-Neural2-A",
    twilioLanguage: "es-US",
    speechLanguage: "es-US",
    prompts: esPrompts,
  },
  zh: {
    twilioVoice: "Google.cmn-CN-Neural2-A",
    twilioLanguage: "cmn-CN",
    speechLanguage: "cmn-CN",
    prompts: zhPrompts,
  },
  vi: {
    twilioVoice: "Google.vi-VN-Neural2-A",
    twilioLanguage: "vi-VN",
    speechLanguage: "vi-VN",
    prompts: viPrompts,
  },
};

const SUPPORTED_VOICE_LANGUAGES = new Set(Object.keys(VOICE_LANGUAGES));

export function getVoiceLanguageConfig(langCode: string): VoiceLanguageConfig {
  if (SUPPORTED_VOICE_LANGUAGES.has(langCode)) {
    return VOICE_LANGUAGES[langCode];
  }
  return VOICE_LANGUAGES.en;
}

export function isVoiceLanguageSupported(langCode: string): boolean {
  return SUPPORTED_VOICE_LANGUAGES.has(langCode);
}

export function getSupportedVoiceLanguages(): string[] {
  return Array.from(SUPPORTED_VOICE_LANGUAGES);
}
