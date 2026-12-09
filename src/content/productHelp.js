// Shared by navigation, in-app help, and authenticated assistant tool responses.
// Static guidance is not evidence of current account permissions or task status.
export const PRODUCT_HELP_VERSION = "2026-11-24.1";
export const PRODUCT_AREAS = [
    {
        path: "/companion",
        name: "Concierge Companion",
        nameAr: "رفيق Concierge",
        description: "Download, install and connect your computer",
        descriptionAr: "نزّل الرفيق وثبّته ووصّل جهازك",
        help: "using-connectors",
    },
    {
        path: "/connectors",
        name: "Connectors",
        nameAr: "الموصلات",
        description: "Connect accounts and choose assistant access",
        descriptionAr: "وصّل الحسابات واختر وصول المساعدين",
        help: "using-connectors",
    },
    {
        path: "/tasks",
        name: "Tasks",
        nameAr: "المهام",
        description:
            "Start work, review results, answer questions, and manage schedules",
        descriptionAr: "ابدأ العمل وراجع النتائج وأجب عن الأسئلة وأدر الجداول",
        help: "using-automations",
    },
    {
        path: "/assistants",
        name: "Assistants",
        nameAr: "المساعدون",
        description:
            "Your personal assistant and specialists, roles, materials, access and memory",
        descriptionAr:
            "مساعدك الشخصي والمتخصصون والأدوار والمواد والوصول والذاكرة",
        help: "using-colleagues",
    },
    {
        path: "/help",
        name: "Help",
        nameAr: "المساعدة",
        description: "Product guidance and support",
        descriptionAr: "إرشادات المنتج والدعم",
        help: "getting-started",
    },
];
export const PRODUCT_HELP = [
    {
        id: "companion",
        area: "/companion",
        title: {
            en: "How do I install Concierge Companion?",
            ar: "كيف أثبّت رفيق Concierge؟",
        },
        text: {
            en: "Open /companion or profile menu → Get Concierge Companion. Download for Mac (Apple silicon and Intel) or Windows. On Mac open the DMG, drag the app to Applications and open it; on Windows run the installer. Return to /companion, select Connect this computer and approve the site/account in the app. Choose a folder for local files; other local apps are added in Connectors. Companion stays in the menu bar/system tray and starts at sign-in after pairing. Keep the computer awake. Local tools work in interactive chat, not scheduled tasks. You can pause the app or disconnect the computer. Use this topic's live companion status/downloads to confirm availability; missing downloads mean an administrator has not published installers yet. Never invent a download link or recommend bypassing operating-system protections.",
            ar: "افتح /companion أو قائمة الملف الشخصي ← تنزيل رفيق Concierge. اختر التنزيل لـMac بمعالج Apple silicon أو Intel، أو Windows. على Mac افتح DMG واسحب التطبيق إلى التطبيقات ثم افتحه؛ وعلى Windows شغّل برنامج التثبيت. عُد إلى /companion واختر توصيل هذا الكمبيوتر ووافق على الموقع والحساب في التطبيق. اختر مجلدًا للملفات المحلية؛ وتُضاف التطبيقات المحلية الأخرى من الموصلات. يعمل الرفيق من شريط القوائم أو علبة النظام ويبدأ عند تسجيل الدخول بعد الاقتران. أبقِ الكمبيوتر مستيقظًا. تعمل الأدوات المحلية في المحادثة التفاعلية وليس المهام المجدولة. يمكنك إيقاف التطبيق مؤقتًا أو فصل الكمبيوتر. استخدم حالة الرفيق وروابط التنزيل المباشرة المرفقة بهذا الموضوع لتأكيد التوافر؛ غيابها يعني أن المسؤول لم ينشر برامج التثبيت بعد. لا تخترع رابط تنزيل ولا تقترح تجاوز وسائل حماية نظام التشغيل.",
        },
    },
    {
        id: "drive_upload",
        area: "/connectors",
        title: {
            en: "Can my assistant upload a picture or file to Google Drive?",
            ar: "هل يمكن لمساعدي رفع صورة أو ملف إلى Google Drive؟",
        },
        text: {
            en: "Yes. Connect Google Drive in /connectors and give the assistant Read and edit access (or Read, edit, and share). Ask it to upload a generated image or a file from Concierge Files/Media using GoogleDrive upload_file. A direct HTTPS download link also works. Attach local files or add them to Files first. Supply a filename and MIME type; an optional destination folder must be selected in Connectors. Uploads support up to 25 MiB. The limited drive.file scope can create new files; whole-Drive access and selecting more existing files are unnecessary. If Google requests reconnection, use Reconnect. The tool verifies the uploaded bytes and returns a Drive file ID/link. Reuse the same requestKey for an identical retry. Check an uncertain upload before starting another; do not claim success without verified:true.",
            ar: "نعم. وصّل Google Drive من /connectors وامنح المساعد وصول القراءة والتعديل أو القراءة والتعديل والمشاركة. اطلب منه رفع صورة مولّدة أو ملف من ملفات Concierge أو الوسائط باستخدام GoogleDrive upload_file. يعمل رابط تنزيل HTTPS مباشر أيضًا. أرفق الملفات المحلية أو أضفها إلى الملفات أولًا. حدّد اسم الملف ونوع MIME؛ ويجب اختيار مجلد الوجهة الاختياري من الموصلات. الحد الأقصى ٢٥ ميبيبايت. يتيح نطاق drive.file المحدود إنشاء ملفات جديدة دون الوصول إلى Drive بالكامل أو اختيار ملفات إضافية. إذا طلب Google إعادة الاتصال فاستخدم إعادة الاتصال. تتحقق الأداة من بيانات الملف المرفوع وتعيد معرّفه ورابطه. أعد استخدام requestKey نفسه عند تكرار الطلب ذاته. تحقق من أي رفع غير مؤكّد قبل بدء آخر، ولا تؤكد النجاح دون verified:true.",
        },
    },
    {
        id: "tasks",
        area: "/tasks",
        title: { en: "Where did Automations go?", ar: "أين ذهبت الأتمتة؟" },
        text: {
            en: "Automations are now Tasks. Your schedules, files, reports, sharing and old links still work. Tasks always opens the task desk; Assistants is a separate destination. Filter by All, Needs you, Working, Scheduled, Done or Drafts. Team history has its own pagination within the list.",
            ar: "أصبحت الأتمتة الآن المهام. تستمر جداولك وملفاتك وتقاريرك ومشاركتك وروابطك القديمة في العمل. تفتح المهام دائمًا قائمة العمل، والمساعدون وجهة منفصلة. صفّ المهام حسب الكل أو تحتاج إليك أو قيد العمل أو مجدولة أو منتهية أو مسودات. لسجل الفرق صفحات إضافية داخل القائمة.",
        },
    },
    {
        id: "start",
        area: "/tasks",
        title: { en: "How do I start a task?", ar: "كيف أبدأ مهمة؟" },
        text: {
            en: "Open Tasks → New task. Describe the result, choose an assistant, and leave When set to Now. Start task saves and starts background work. Save draft saves without running. Materials and details holds supporting files, acceptance criteria, a short name, and optional rich-page output. If a start fails after saving, retry the saved draft instead of creating another task.",
            ar: "افتح المهام ← مهمة جديدة. صف النتيجة واختر المساعد واترك الموعد على الآن. يحفظ زر بدء المهمة العمل ويشغّله في الخلفية. يحفظ زر حفظ مسودة دون تشغيل. تضم المواد والتفاصيل الملفات المساندة ومعايير القبول والاسم وخيار الصفحة التفاعلية. إذا تعذّر التشغيل بعد الحفظ فأعد المحاولة من المسودة المحفوظة.",
        },
    },
    {
        id: "task_api",
        area: "/tasks",
        title: {
            en: "How do I publish a Task as an API?",
            ar: "كيف أنشر مهمة كواجهة برمجة؟",
        },
        text: {
            en: "Open Share → API in the Task. Publish a new pathway or take over one of your Workspace pathway names. Existing Cortex API credentials can invoke the Task. Pick the Assistant connections and your own connections that API calls may use. From chat, use ManageTaskApi to list, publish or remove endpoints and ManageAssistantConnections to attach an account to an Assistant. Unpublishing restores the Workspace.",
            ar: "من المهمة افتح مشاركة ← واجهة البرمجة. انشر مساراً جديداً أو استخدم اسم مسار لإحدى مساحات عملك. يستطيع مستخدمو واجهة Cortex استدعاء المهمة ببيانات اعتمادهم الحالية. حدد اتصالات المساعد واتصالاتك التي ستتاح للواجهة. يمكنك إدارة النشر والاتصالات من الدردشة. يعيد إلغاء النشر توجيه الطلبات إلى مساحة العمل.",
        },
    },
    {
        id: "schedules",
        area: "/tasks",
        title: {
            en: "Can tasks run later or regularly?",
            ar: "هل يمكن تشغيل المهام لاحقًا أو دوريًا؟",
        },
        text: {
            en: "Choose Later for one future run, Repeat for a recurring schedule, or File changes for a supported workspace folder watch. Check the displayed timezone, then Schedule task. File watches only run while the shared workspace is running. Edit a task to fine-tune its schedule or pause future runs. Pausing a schedule does not cancel work already running.",
            ar: "اختر لاحقًا لتشغيل واحد في المستقبل، أو تكرار لجدول دوري، أو تغيّرات الملفات لمراقبة مجلد مدعوم في مساحة العمل. راجع المنطقة الزمنية ثم اضغط جدولة المهمة. تعمل مراقبة الملفات فقط أثناء تشغيل مساحة العمل المشتركة. عدّل المهمة لضبط الجدول أو إيقاف التشغيلات القادمة؛ إيقاف الجدول لا يلغي العمل الجاري.",
        },
    },
    {
        id: "assistant",
        area: "/assistants",
        title: {
            en: "Which assistant is mine?",
            ar: "أي المساعدين هو مساعدي؟",
        },
        text: {
            en: "Your personal assistant is marked Your assistant. Specialists have a role and a short ID to distinguish similar names. Open an assistant to Chat or Assign task. Your preferences shows model, thinking and memory learning. Choose Save changes and wait for Changes saved; Discard restores saved preferences. These settings apply to you even for a shared assistant. If Skills and materials fails to load, choose Retry materials; an error does not mean no files are attached. Role, Skills and materials and Memory sections appear when useful controls or content are available. Owners can pause or archive under Manage assistant. Use Manage your connections for account access. An assistant's separate memory does not mean its workspace credentials are isolated.",
            ar: "يحمل مساعدك الشخصي علامة مساعدك الشخصي. للمساعدين المتخصصين دور ومعرّف مختصر لتمييز الأسماء المتشابهة. افتح المساعد للدردشة أو إسناد مهمة. تعرض تفضيلاتك النموذج والتفكير وتعلّم الذاكرة. اختر حفظ التغييرات وانتظر تأكيد الحفظ؛ يعيد تجاهل التفضيلات المحفوظة. تخصك هذه الإعدادات حتى مع المساعد المشترك. إذا تعذّر تحميل المهارات والمواد، اختر إعادة تحميل المواد؛ لا يعني الخطأ عدم وجود ملفات مرفقة. تظهر أقسام الدور والمواد والذاكرة عندما تتوفر أدوات أو محتوى مفيد. يمكن للمالك الإيقاف المؤقت أو الأرشفة من إدارة المساعد. استخدم إدارة اتصالاتك لوصول الحسابات. الذاكرة المنفصلة لا تعني عزل بيانات اعتماد مساحة العمل.",
        },
    },
    {
        id: "waiting",
        area: "/tasks",
        title: {
            en: "What needs my attention?",
            ar: "ما الذي يحتاج إلى تدخّلي؟",
        },
        text: {
            en: "Needs you includes pending questions and work that failed or needs status verification. Open the task or team to see the question, error or current status. Answer in the existing conversation. Never interpret silence as approval or start another team just to check progress. Use live task tools to confirm status.",
            ar: "تضم تحتاج إليك الأسئلة المعلّقة والعمل الذي فشل أو يحتاج إلى التحقق من حالته. افتح المهمة أو الفريق لعرض السؤال أو الخطأ أو الحالة الحالية، وأجب في المحادثة الموجودة. لا يُعدّ الصمت موافقة، ولا تبدأ فريقًا آخر لمجرد التحقق من التقدم. استخدم أدوات المهام المباشرة للتحقق من الحالة.",
        },
    },
    {
        id: "teams",
        area: "/tasks",
        title: { en: "How do teams work?", ar: "كيف تعمل الفرق؟" },
        text: {
            en: "Teams search for existing specialists first. When no assistant fits, the coordinator can CreateAssistant, equip it with ManageAssistantMaterials, then recruit and assign it. New specialists are private by default; public means all signed-in Concierge users. Authors and coauthors can maintain attached skills and files in chat or background tasks; viewers cannot. Read before writing and handle revision conflicts. LoadSkill reads built-in and personal skills in any context; built-ins are not editable and cannot enable unavailable browser tools. In New task, choose the assistant responsible and optionally let it assemble a team when specialists would help. Team formation is decided during execution, not guaranteed by the checkbox. The coordinator retains responsibility for the result. Open team work to see the brief, pending questions, members, activity and outcomes. Stop a team from its existing team page and confirm its final state; pausing an assistant only stops future scheduled work.",
            ar: "تبحث الفرق عن متخصصين موجودين أولاً. إذا لم يناسب أي مساعد الدور، يمكن للمنسّق إنشاء متخصص خاص افتراضياً وتجهيزه بالمهارات والمواد ثم ضمّه وإسناد العمل إليه. الإتاحة العامة تشمل جميع مستخدمي Concierge المسجلين. يصون المالكون والمؤلفون المشاركون المواد في المحادثة والخلفية؛ لا يستطيع المشاهدون تعديلها. اقرأ قبل الكتابة وتعامل مع تعارض النسخ. تُقرأ المهارات المدمجة والشخصية في جميع السياقات؛ المهارات المدمجة غير قابلة للتعديل ولا تتيح أدوات متصفح غير متوفرة. في مهمة جديدة اختر المساعد المسؤول، ويمكنك السماح له بتشكيل فريق عند الحاجة إلى متخصصين. يُقرّر تشكيل الفريق أثناء التنفيذ ولا يضمنه مربع الاختيار. يبقى المنسّق مسؤولًا عن النتيجة. افتح عمل الفريق لعرض الموجز والأسئلة والأعضاء والنشاط والنتائج. أوقف الفريق من صفحته الموجودة وتحقق من حالته النهائية؛ إيقاف المساعد مؤقتًا يوقف الأعمال المجدولة القادمة فقط.",
        },
    },
    {
        id: "results",
        area: "/tasks",
        title: { en: "Where are my results?", ar: "أين أجد النتائج؟" },
        text: {
            en: "Open a task for its latest result, pending question and run history. Existing full-page and run links remain valid. Done shows finished work; a recurring task can be Scheduled even after a completed run. Run on demand describes a manual schedule, not a failed or disabled task. Results follow the task's saved retention and sharing settings.",
            ar: "افتح المهمة للاطلاع على أحدث نتيجة والسؤال المعلّق وسجل التشغيل. تظل روابط النتائج والصفحات الكاملة صالحة. تعرض منتهية الأعمال المكتملة، وقد تظهر المهمة المتكررة ضمن مجدولة بعد اكتمال تشغيلها. يصف التشغيل عند الطلب جدولًا يدويًا وليس مهمة معطلة. تتبع النتائج إعدادات الاحتفاظ والمشاركة المحفوظة.",
        },
    },
    {
        id: "access",
        area: "/assistants",
        title: {
            en: "What can an assistant access?",
            ar: "إلى ماذا يستطيع المساعد الوصول؟",
        },
        text: {
            en: "Review profile → Capabilities for connections and Secrets. Enter credentials in the Secrets form, not chat. Assistants share your workspace and its environment secrets; folders are not credential isolation. Google Drive follows selected files and per-assistant access settings. Disconnect or revoke a connection in profile settings; deleting a secret does not erase prior chat or external copies. Static help cannot confirm live access. Background work cannot use browser-only controls and may need your answer to continue.",
            ar: "راجع الملف الشخصي ← الإمكانات للاتصالات والأسرار. أدخل بيانات الاعتماد في نموذج الأسرار لا في المحادثة. يشترك المساعدون في مساحة عملك وأسرار بيئتها، ولا تعزل المجلدات بيانات الاعتماد. يتبع Google Drive الملفات المحددة وإعدادات وصول كل مساعد. افصل الاتصال أو ألغِه من الملف الشخصي؛ حذف السر لا يمحو نسخ المحادثات أو النسخ الخارجية السابقة. لا تثبت المساعدة الثابتة الوصول الحالي. لا يمكن للعمل في الخلفية استخدام عناصر التحكم المتاحة في المتصفح فقط، وقد يحتاج إلى إجابتك للمتابعة.",
        },
    },
];
export function readProductHelp({ topic = "overview", locale = "en" } = {}) {
    const language = locale === "ar" ? "ar" : "en";
    const entries =
        topic === "overview"
            ? PRODUCT_HELP
            : PRODUCT_HELP.filter((entry) => entry.id === topic);
    return {
        version: PRODUCT_HELP_VERSION,
        locale: language,
        staticGuidance: true,
        topics: PRODUCT_HELP.map((entry) => ({
            id: entry.id,
            title: entry.title[language],
        })),
        entries: entries.map((entry) => ({
            id: entry.id,
            title: entry.title[language],
            text: entry.text[language],
            route: entry.area,
            help: `/help/guides/${PRODUCT_AREAS.find((area) => area.path === entry.area).help}`,
        })),
    };
}
