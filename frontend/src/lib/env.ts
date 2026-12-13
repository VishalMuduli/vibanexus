export const env = {
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    (process.env.NODE_ENV === 'production' ? '/api/v1' : 'http://localhost:8000/api/v1'),
  firebase: {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyDtYQAfBlpbPsmJVTCw2rHMjpCzvjVpbpE',
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'vibanexus.firebaseapp.com',
    databaseURL:
      process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ||
      'https://vibanexus-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'vibanexus',
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'vibanexus.firebasestorage.app',
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '780362070150',
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:780362070150:web:58bab139d301f2b12cb907',
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-09G3B8T06Z',
  },
} as const;
