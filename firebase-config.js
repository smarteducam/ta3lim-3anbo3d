// إعدادات Firebase العامة للمنصة (ليست سرية؛ الحماية تتم عبر قواعد Firestore)
export const firebaseConfig = {
  apiKey: "AIzaSyDpft8dy2n_KH9pzuCCHZzAMhyjfPgm1T0",
  authDomain: "smarteducam-c49bc.firebaseapp.com",
  projectId: "smarteducam-c49bc",
  storageBucket: "smarteducam-c49bc.firebasestorage.app",
  messagingSenderId: "1071919953801",
  appId: "1:1071919953801:web:d4e2fc023b783f16de5358"
};

// حسابات المدير: يجب أن تطابق القائمة في firestore.rules
export const ADMIN_EMAILS = ["jamalaitchikhe@gmail.com"];
