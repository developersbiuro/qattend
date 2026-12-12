import React, { useState } from 'react';

/* Phase 10C owner rule: "hr section k liye guide b honi cahiye, help
   ka button us section k mutabiq" — every section carries its own
   ? Help button opening THAT section's guide. Central registry:
   edit guide text here only. Content describes real behaviour. */

export const GUIDES = {
  dashboard: {
    title: 'Dashboard Guide',
    about: 'Poori college attendance ka summary — class-wise, subject-wise aur teacher-wise. Numbers real records se aate hain, koi fake data nahi.',
    steps: [
      'Upar wale cards me total students, teachers, subjects aur aaj ki attendance dekhen.',
      'Class-wise Attendance me kisi class par click karen — us class ke subjects khul jayenge.',
      'Teacher-wise view ke liye toggle use karen — har teacher ke subject × class rows milenge.',
      'Percentage = (Present + Late) ÷ Eligible lectures. Exactly 75% defaulter NAHI hota, 75% se kam defaulter hai.',
    ],
    notes: ['Teacher ko sirf apni assigned classes dikhti hain.', 'Scheduled (na hone wale) lectures percentage me count nahi hote.'],
  },
  register: {
    title: 'Register Students / Subjects Guide',
    about: 'Yahan naye students aur subjects add hote hain. Har field apni jagah — Department, Programme, Session, Semester, Shift, Group alag alag select karen.',
    steps: [
      'Student ke liye: Name, College Roll, GC Roll, Phone likhen. Phone 03XX-XXXXXXX format me likhein — dash khud lag jayega, +92 wala number bhi chalega.',
      'Phir Department → Programme → Session → Semester → Shift → Group select karen (Programme department ke hisaab se khud filter hota hai).',
      'Save karen. College Roll duplicate hoga to system rok dega.',
      'Bohat saare students hon to CSV Import use karen — pehle preview dikhega, phir confirm karen.',
      'Student ne document (medical certificate waghera) attach kiya ho to application par 📎 file ka button ayega — dabane se document khulega. Sirf Admin/HOD aur assigned teacher dekh sakte hain, har access audit log me likha jata hai.',
      'Send on WhatsApp button dabayen — aap ka apna WhatsApp khulega, message pehle se likha hoga. Bas Send dabayen, message aap ke apne number se jayega. Bhejne se pehle message badal bhi sakte hain.',
      'Subject ke liye Subjects tab me name + code + department den; "+ Add new subject" dusri screens se bhi milta hai.',
    ],
    notes: ['Student delete nahi hota — sirf Deactivate hota hai, history mehfooz rehti hai.', 'QR card College Roll se banta hai, is liye roll ghalat na likhen. Card reissue ho to purana card/screenshot scan nahi hoga.'],
  },
  teachers: {
    title: 'Faculty Management Guide',
    about: 'Teacher records, profile, permissions aur account lifecycle yahan hai. Subject assign karna Teaching Assignments se hota hai — ye screen sirf faculty records ke liye hai.',
    steps: [
      'Add Teacher: Student Register tab se name, Teacher ID, home department, shift aur temporary password den. Teacher pehli login par password change karega.',
      'Profile me employee ID, email, phone (03XX-XXXXXXX format), designation aur department memberships set karen — Teaching Assignment sirf usi department ki ho sakti hai jis ka teacher member ho.',
      'Permissions & Legacy Scope me permission toggles (Register students, Approve leaves, Reports waghera) on/off karen.',
      'Purani checkbox classes wahan read-only dikhti hain — woh ab bhi access deti hain. "Convert to Teaching Assignment" se har row ko proper assignment me badal sakte hain.',
      'Subject lagana ho to "Assign a subject" dabayen ya Teaching Assignments section kholen (Teacher → Subject → Class).',
      'Password bhool jaye to Reset karen — purani sessions khatam ho jayengi.',
    ],
    notes: ['Teacher delete nahi hota, Deactivate hota hai — history mehfooz rehti hai.', 'Legacy scope aur Teaching Assignments dono saath chalte hain, kisi ki access khatam nahi hoti.'],
  },
  hods: {
    title: 'HODs Guide',
    about: 'HOD accounts sirf Super Admin banata hai. HOD ko full admin powers hain, lekin woh dusre HOD ya Super Admin ko manage nahi kar sakta.',
    steps: [
      'Add HOD: name, login ID, department, phone (optional, 03XX-XXXXXXX format) aur temporary password den.',
      'HOD pehli login par password lazmi change karega.',
      'HOD password bhool jaye to woh request bhejega — yahan Password Reset Requests me Approve karen, one-time code HOD ko den.',
      'Zaroorat paray to HOD ko Deactivate karen — uski sessions foran khatam ho jayengi.',
    ],
    notes: ['Code sirf ek dafa dikhta hai aur 30 minute me expire ho jata hai.', 'Bina Super Admin approval ke HOD password reset nahi hota.'],
  },
  offerings: {
    title: 'Subject Offerings Guide',
    about: 'Offering matlab: ek subject, ek exact class ke liye — Department, Programme, Session, Semester, Shift, Group. Wahi subject dusre semester/batch me bhi add ho sakta hai (aagey-peeche rule).',
    steps: [
      'Department → Programme → Session → Semester → Shift → Group select karen.',
      'Subject select karen. Subject list me na ho to "+ Add new subject" se wahin add kar len, page change nahi hoga.',
      'Academic year aur dates (optional) de kar Add offering karen. Class selected rehti hai, agla subject foran add karen.',
      'Teacher lagane ke liye offering ke samne "Assign Teacher →" dabayen — form bhara hua khulega.',
      '"Assign & Schedule →" se teacher assign aur timetable entry ek hi flow me ban jati hai (din, period, room select kar ke).',
    ],
    notes: ['Wahi subject + wahi class + overlapping dates dobara add nahi hoga (duplicate rok).', 'Dusre department ka aam subject is class ko nahi lag sakta — lekin Shared/common subject (maslan THQ) ek hi record se har department ki class ko lag sakta hai; picker me us par Shared likha ayega.'],
  },
  teaching: {
    title: 'Teaching Assignments Guide',
    about: 'Teacher ko subject assign karna — date sheet wale fields: Department, Programme, Session, Semester, Shift, Group, Subject, Teacher. Har field alag hai.',
    steps: [
      'Department select karen, phir Programme, Session, Semester, Shift aur Group — har step par options kam hoti jayengi.',
      'Subject select karen (sirf us class ke offered subjects dikhenge).',
      'Teacher select karen. Teacher us department ka member hona chahiye.',
      'Dates optional hain. Assign Teacher dabayen — bas.',
      'Timetable bhi saath lagana ho to Mode me "Assign & Schedule" select karen: Days (Mon–Wed / Thu–Sat / ek din), Period, Room, dates aur Draft/Published select kar ke "Assign Teacher & Schedule" dabayen.',
      'Neeche list me har assignment ke saare fields alag columns me dikhte hain; Edit / Schedule / Deactivate wahin se hota hai.',
    ],
    notes: ['Ek teacher par bohat zyada assignments hon to system warning dega — confirm kar ke phir bhi assign ho sakta hai.', 'Purani checkbox classes bhi saath chalti hain; assignment un ke ilawa extra access deta hai.', 'Assign & Schedule me teacher/class/room double-book ho to kuch bhi save nahi hota — pehle conflict theek karen.'],
  },
  timetable: {
    title: 'Timetable Builder Guide',
    about: 'Kagaz wali date sheet jaisi grid — periods columns me (Morning Period 1–6, Evening Period 7–9), classes rows me. Har khane me subject code, group, teacher aur room dikhta hai.',
    steps: [
      'Upar Shift, Department, Programme, Session, Semester select karen — class ki row aa jayegi.',
      'Din select karen: "Mon–Wed" ya "Thu–Sat" block, ya koi ek din. Evening me pehle 3 din ek set of subjects, agle 3 din agla set.',
      'Khaali khane (+) par click karen — form us class, din aur period ke saath bhara hua khulega.',
      'Fields alag alag bharen: Group, Subject Offering (optional), Subject, Teacher, Lecture Type, Period, Room, dates.',
      '"Save as Draft" karen — draft students/teachers ko NAHI dikhta. Saari entries tayyar ho jayen to "Publish Timetable" dabayen.',
      'Publish par lectures khud ban jate hain, teachers ko notification jati hai, students ko My Timetable dikhne lagta hai.',
      'Bhare khane par click kar ke entry edit karen. Published entry edit karne se nayi revision banti hai, purani history me rehti hai.',
    ],
    notes: [
      'Friday par Friday timings khud lagti hain (Period wahi, time alag).',
      'Teacher, class ya room double-book ho to system rok dega aur wajah batayega.',
      'Offering link ho to teacher ki Teaching Assignment lazmi verify hoti hai — assignment na ho to pehle Teaching Assignments me assign karen.',
      'Holiday wale din lecture nahi banta. Ho chuka lecture kabhi change/delete nahi hota.',
    ],
  },
  myTimetable: {
    title: 'My Timetable Guide',
    about: 'Published timetable din ke hisaab se — period, time, subject, teacher/class, group aur room. Draft timetable yahan kabhi nahi dikhta.',
    steps: [
      'Har din ke lectures period order me dikhte hain (1st, 2nd, 3rd lecture).',
      'Friday ke timings baqi dinon se alag hote hain — time column gaur se dekhen.',
      'Evening me Mon–Wed ek set of subjects hota hai, Thu–Sat agla set.',
      'Timetable khaali ho to matlab Admin/HOD ne abhi publish nahi kiya.',
    ],
    notes: ['Attendance My Lectures se mark hoti hai; ye sirf schedule hai.'],
  },
  teacherAttendance: {
    title: 'Teacher Attendance Guide',
    about: 'HOD/Super Admin har teacher ki rozana attendance lagata hai — Present, Absent, Late ya Leave.',
    steps: [
      'Date select karen (default aaj). Saare active teachers ki list aa jayegi.',
      'Har teacher ke samne Present / Absent / Late / Leave dabayen. Remarks optional hain.',
      'Sab present hon to "Mark All Present" dabayen, phir jo absent/late hai usay badal den.',
      '"Save Attendance" dabayen — ek hi dafa saari save ho jati hai.',
      'Purani date ki attendance badalni ho to date select kar ke wajah (reason) lazmi likhen.',
      'Neeche Monthly Summary me har teacher ke Present/Absent/Late/Leave aur % dikhta hai; Export CSV se download karen.',
    ],
    notes: ['Ek teacher ki ek din me ek hi attendance hoti hai — dobara save karne se wahi record update hota hai.', 'Har mark/change audit log me likha jata hai ke kis ne kab lagayi.'],
  },
  myTeacherAttendance: {
    title: 'My Attendance Guide (Teacher)',
    about: 'Aap ki apni teacher attendance jo HOD/Super Admin lagata hai. Sirf aap ko dikhti hai.',
    steps: [
      'Month select karen — us month ki saari dates, status aur remarks dikhenge.',
      'Upar Present/Absent/Late/Leave ka total aur percentage hai.',
      'Koi entry ghalat lage to HOD ko batayen — wohi theek kar sakta hai, wajah ke saath.',
    ],
    notes: ['Percentage = (Present + Late) ÷ (Total − Leave).'],
  },
  lectures: {
    title: 'My Lectures Guide (Lecture-wise)',
    about: 'Aap ke lectures order me: Morning section aur Evening section, 1st Lecture, 2nd Lecture, 3rd Lecture… period number aur time ke saath.',
    steps: [
      'Date select karen (default aaj). Apne lectures Morning/Evening sections me period order me dikhenge.',
      'Class shuru ho to lecture Open karen — attendance sirf Open lecture me mark hoti hai.',
      'Mark Attendance se QR scan ya list se Present/Absent/Late mark karen.',
      'Class khatam ho to Close karen. Unmarked students ko Absent mark karne ki confirmation aayegi.',
    ],
    notes: ['Dusre teacher ka lecture aap ko nahi dikhega.', 'Evening me 3 lectures hote hain (Period 7, 8, 9), Morning me 6 (Period 1–6).'],
  },
  attendance: {
    title: 'Mark Attendance Guide',
    about: 'QR scan ya list se attendance mark karen. Sirf Open lecture me marking hoti hai.',
    steps: [
      'Pehle My Lectures se aaj ka lecture Open karen (ya yahan class select kar ke lecture shuru karen).',
      'Student ka ID card QR scan karen — QR me College Roll ke sath secret card code hota hai, purana card scan nahi hota.',
      'Camera na chale to list me student ke samne Present / Absent / Late dabayen.',
      'Send on WhatsApp button dabayen — aap ka apna WhatsApp khulega, message pehle se likha hoga. Bas Send dabayen, message aap ke apne number se jayega. Bhejne se pehle message badal bhi sakte hain.',
      'Ghalti ho jaye to dobara sahi status mark karen; correction audit log me likhi jati hai.',
      'Sab mark ho jayen to lecture Close kar den.',
    ],
    notes: ['Ek student ek lecture me ek hi dafa count hota hai — duplicate scan "already marked" kahega.', 'Deactivated student mark nahi ho sakta.'],
  },
  leaves: {
    title: 'Leave Requests Guide',
    about: 'Student ki leave applications yahan approve/reject hoti hain.',
    steps: [
      'Pending list me application kholen — student, dates aur reason dekhen.',
      'Approve karen to un dates ki Absent entries Leave me badal jayengi aur percentage se nikal jayengi (policy on ho to).',
      'Reject karte waqt remarks lazmi likhen — student ko wajah pata chalegi.',
      'Student ko notification khud chali jati hai.',
      'Send on WhatsApp button dabayen — aap ka apna WhatsApp khulega, message pehle se likha hoga. Bas Send dabayen, message aap ke apne number se jayega. Bhejne se pehle message badal bhi sakte hain.',
    ],
    notes: ['Teacher sirf apni classes ke students ki leave dekh sakta hai.', 'Admin kisi faislay ko reason de kar override kar sakta hai; purana faisla history me rehta hai.'],
  },
  reports: {
    title: 'Reports Guide',
    about: '9 report types: Daily, Lecture-wise, Student Summary, Subject-wise, Department-wise, Teacher-wise, Monthly, Semester, Defaulters.',
    steps: [
      'Report type select karen, phir filters (department, programme, session, semester, shift, dates) lagayen.',
      'Summary cards aur table me result dekhen; sorting aur pages neeche hain.',
      'Export ke liye CSV / Excel / PDF select karen — pehle preview dikhega, phir download hoga.',
      'Defaulter report me threshold se kam attendance wale students aate hain.',
      'Defaulter ya Summary row me Send on WhatsApp button hai — aap ka apna WhatsApp khulega, shortage wala message pehle se likha hoga (student ka naam, us ki attendance % aur required %). Bas Send dabayen, message aap ke apne number se jayega.',
    ],
    notes: ['Har report wahi ek calculation use karti hai jo dashboard par hai.', 'Teacher ko sirf apni classes ka data milta hai.'],
  },
  news: {
    title: 'News Guide',
    about: 'College notices — Notice, Event, Holiday, Examination, General. English ya Urdu, dono chalti hain.',
    steps: [
      'Admin/HOD: Add News me title, body, category aur audience (All / Students / Teachers / Staff) select karen.',
      'Zaroori notice ko Pin karen — woh upar rahega. Start date den to news us din khud publish + alert ho jayegi; expiry date ke baad news khud archive ho jati hai (readers ko nahi dikhti, manage list me rehti hai).',
      'Announcement (bell) bhi start/expiry date le sakti hai — default 30 din baad khud expire ho jati hai.',
      'Publish karte hi students ko alert notification chali jati hai (All/Students audience par).',
      'Purani news Archive karen; delete bhi ho sakti hai.',
    ],
    notes: ['Teachers/Staff wali news students ko alert nahi bhejti.', 'Urdu text jaisa likhenge waisa hi dikhega.'],
  },
  academic: {
    title: 'Academic Setup Guide',
    about: 'Departments, Programmes, Sessions, Semesters, Shifts, Groups, Rooms, Period Templates aur Subjects — sab records yahan manage hote hain.',
    steps: [
      'Har tab me record add/edit karen. Programme hamesha apne Department ke neeche banta hai.',
      'Period Templates: Morning = 6 lectures (Period 1–6), Evening = 3 lectures (Period 7–9), Friday timings alag. Times yahan se badal sakte hain.',
      'Group class ke hisaab se banta hai (maslan Group 1-3, BS-IT 7th Evening).',
      'Record Deactivate karne se pehle system batata hai ke woh kahan use ho raha hai.',
      'Common subject (maslan THQ — Translation of Holy Quran) ke liye Subjects tab me "Shared / common subject" tick karen: ek hi record har department me offer ho jayega, har department ke liye alag subject banane ki zaroorat nahi. Programmes tick karen jin par ye lagta hai (koi tick na ho to sab programmes).',
    ],
    notes: ['Delete ka option nahi hai — Deactivate karen, history mehfooz rehti hai.', 'Naam change karne se purane records khud update ho jate hain.'],
  },
  settings: {
    title: 'Settings Guide',
    about: 'Attendance policy, defaulter threshold, teacher workload warning, WhatsApp alerts, demo dataset aur system health.',
    steps: [
      'Defaulter Threshold set karen (default 75%). Late counts aur Leave exclude wale switches bhi yahin hain — Save karte hi har jagah apply ho jata hai.',
      'Teacher workload warning: itni assignments se zyada par system confirm poochhega (rok nahi lagata).',
      'WhatsApp alerts: pehle ZapClaw me dono templates approve karwayen, phir API key daal kar toggle ON karen.',
      'Demo Dataset card se college timetable wala demo data load/remove hota hai — removal sirf demo records delete karta hai.',
      'Lectures rozana background me bhi generate hote hain (daily maintenance); timetable screen kholne par bhi khud top-up ho jata hai — dono tareeqay duplicate lecture nahi banate.',
      'MFA (Two-Factor): Settings ke MFA card se ON karen — apni email likhein, OTP code aap ki email par ayega, wo 6-digit code de kar confirm karen. Koi authenticator app nahi chahiye. Har login par password ke baad OTP email par ayega. Recovery codes sambhal kar rakhen.',
    ],
    notes: ['Policy change audit log me likha jata hai.', 'Demo data remove karne se asal records ko kuch nahi hota.'],
  },
  audit: {
    title: 'Audit Log Guide',
    about: 'System me jo important change hua, woh yahan likha hai — kis ne, kab, kya kiya. Ye record delete/edit nahi ho sakta.',
    steps: [
      'Type filter se sirf ek qisam ke actions dekhen (maslan teaching-assignment-create).',
      'Actor aur date range filter lagayen.',
      'Export CSV se filtered log download karen.',
    ],
    notes: ['Passwords aur codes audit log me kabhi nahi likhe jate.'],
  },
  cards: {
    title: 'QR ID Cards Guide',
    about: 'Student ID cards — QR code me College Roll No. ke sath secret card code hota hai.',
    steps: [
      'Class select karen, students ki list aayegi.',
      'Card preview dekhen, Print / Download button dabayen.',
      'Card gum ho jaye to Reissue karen — wajah likhni hogi, record ban jayega.',
    ],
    notes: ['Reissue se purani print copy aur shared screenshot band ho jate hain — naya QR code banta hai.', 'Purane print card dobara print karne honge.', 'Teacher ka QR card nahi hota.'],
  },
  myAttendance: {
    title: 'My Attendance Guide',
    about: 'Aap ki apni attendance — overall percentage, subject-wise aur lecture-by-lecture history.',
    steps: [
      'Upar overall percentage aur Present/Absent/Total lectures dekhen.',
      'Subject-wise table me har subject ki attendance alag dikhti hai.',
      'History me har lecture ki date aur status hai. Filter se date range select kar sakte hain.',
      'Koi entry ghalat lage to us par Correction Request bhejen — teacher/Admin faisla karega.',
    ],
    notes: ['75% se kam attendance par aap defaulter list me aa sakte hain.', 'Approved leave wale lectures percentage me count nahi hote.'],
  },
  mySubjects: {
    title: 'My Subjects Guide',
    about: 'Aap ko assign kiye gaye subjects, class ke hisaab se group kiye hue — Teaching Assignments aur purani checkbox classes dono shamil hain.',
    steps: [
      'Har class ke neeche us ke subjects aur lecture counts dekhen.',
      'Subject ke neeche recent lectures ki dates aur status hai.',
      'Koi subject missing lage to Admin/HOD se Teaching Assignment karwayen.',
    ],
    notes: ['Sirf wahi subjects dikhte hain jo aap ko assign hain.'],
  },
  myCard: {
    title: 'My QR ID Card Guide',
    about: 'Ye aap ka digital ID card hai. QR me aap ka College Roll No. aur secret card code hai — card reissue ho to purana screenshot scan nahi hoga, naya card print karen.',
    steps: [
      'Class me teacher QR scan kar ke attendance mark karta hai — card saath rakhen.',
      'Card Download/Print kar sakte hain.',
      'Card gum ho jaye to foran teacher/Admin ko batayen — woh card ko Lost mark kar ke naya card (new version) reissue kar dega.',
      'Card ka status (Active / Lost / Deactivated) aur version isi page par dikhta hai. Lost ya Deactivated card scan par attendance mark nahi karta.',
    ],
    notes: ['QR login ke liye nahi hai — login College Roll + password se hota hai.'],
  },
  myLeave: {
    title: 'Leave Application Guide',
    about: 'Leave ke liye online apply karen. Aap ki class ki details profile se khud aa jati hain.',
    steps: [
      'From date, To date aur reason select karen, tafseel likhen. Contact number 03XX-XXXXXXX format me likhein.',
      'Chahen to supporting document attach karen (medical certificate waghera) — PDF, JPG ya PNG, zyada se zyada 5 MB. Sirf aap ke teacher aur Admin/HOD use dekh sakte hain.',
      'Submit karen — teacher/Admin ko notification chali jayegi.',
      'My Leave Applications me status dekhen: Pending, Approved ya Rejected (remarks ke saath).',
      'Pending application wapas bhi le sakte hain (Withdraw).',
    ],
    notes: ['Wahi dates dobara apply nahi hoti jab tak pehli Pending/Approved hai.', 'Approved leave attendance percentage ko nuqsan nahi deti.'],
  },
  myClasses: {
    title: 'My Classes Guide',
    about: 'Har woh class jo aap parhate hain — exact scope (Department, Programme, Session, Semester, Shift, Group), subjects aur students ki tadaad.',
    steps: [
      'Har class ke neeche us ke subjects aur active students ki tadaad dikhti hai.',
      '"Legacy scope" chip wali class purane checkbox tareeqay se assign hai — woh bhi poori access deti hai.',
      'Koi class missing lage to Admin/HOD se Teaching Assignment karwayen.',
    ],
    notes: ['Sirf aap ki apni classes dikhti hain.'],
  },
  studentMySubjects: {
    title: 'My Subjects Guide',
    about: 'Aap ki class ke subjects aur un ke teachers — jo subjects Admin/HOD ne aap ki class ko offer kiye hain.',
    steps: [
      'Har subject ke samne code, type (Theory/Practical) aur teacher ka naam hai.',
      'Group wala subject sirf usi group ko dikhta hai; "Whole class" sab ke liye hai.',
      'Subject missing ho ya teacher assign na ho to apne teacher/HOD ko batayen.',
    ],
    notes: ['Attendance har subject ki My Attendance me alag dikhti hai.', 'Schedule My Timetable me hai.'],
  },
  install: {
    title: 'RollSync App Install Guide (Desktop + Mobile)',
    about: 'RollSync website hi app ban jati hai — install karne par desktop par window aur mobile par home-screen icon milta hai. Wahi account, wahi live data; camera se QR scan bhi app me chalta hai.',
    steps: [
      'Sab se asaan: rollsync.malac.pp.ua/download kholen — wahan bara Install button aur har device ke steps hain, login ki zaroorat nahi.',
      'Desktop (Windows, Chrome/Edge): site kholen, neeche "Install App" banner par click karen — ya address bar ke right side install icon dabayen. App alag window me khulegi, taskbar/Start me bhi mil jayegi.',
      'Android (Chrome): "Install App" banner dabayen, phir Install confirm karen. Icon home screen par aa jayega.',
      'iPhone/iPad (Safari): Share button dabayen → "Add to Home Screen" → Add. Apple khud prompt nahi deta, is liye ye steps khud karne hote hain.',
      'Install ke baad login wahi purana hai — Admin, HOD, Teacher, Student sab ke account waisay hi chalte hain.',
      'Naya version aye to app khud "Naya version tayyar hai — Refresh karen" bata degi; purani app par atakne ka khatra nahi.',
    ],
    notes: [
      'Attendance aur data ke liye internet lazmi hai — offline attendance save nahi hoti, app saaf bata degi ke internet nahi hai.',
      'Banner band kar den to 7 din tak dobara nahi ayega; browser menu se kabhi bhi install kar sakte hain.',
    ],
  },
  account: {
    title: 'My Account Guide',
    about: 'Aap ki profile, assignments, permissions aur password change.',
    steps: [
      'My Assignments me aap ki classes aur teaching assignments dikhti hain.',
      'Permissions chips batate hain ke aap ko kya allowed hai.',
      'Password change karne ke liye current password de kar naya password set karen.',
    ],
    notes: ['Assignments sirf Admin/HOD badal sakta hai.'],
  },
};

export function HelpButton({ guide }) {
  const [open, setOpen] = useState(false);
  const g = GUIDES[guide];
  if (!g) return null;
  return (
    <>
      <button type="button" className="btn small ghost help-btn" onClick={() => setOpen(true)}
        aria-label={`Help: ${g.title}`} title={g.title}>? Help</button>
      {open && (
        <div className="help-overlay" role="dialog" aria-modal="true" aria-label={g.title}
          onClick={() => setOpen(false)}>
          <div className="help-modal" onClick={(e) => e.stopPropagation()}>
            <div className="help-head">
              <h3 style={{ margin: 0 }}>{g.title}</h3>
              <button type="button" className="btn small ghost" onClick={() => setOpen(false)} aria-label="Close help">✕</button>
            </div>
            <p className="muted">{g.about}</p>
            <h4>Kaise karen — step by step</h4>
            <ol className="help-steps">
              {g.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
            {g.notes && g.notes.length > 0 && (
              <>
                <h4>Notes / aam ghaltiyan</h4>
                <ul className="help-steps">
                  {g.notes.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </>
            )}
            <button type="button" className="btn" onClick={() => setOpen(false)}>Got it — Close</button>
          </div>
        </div>
      )}
    </>
  );
}
