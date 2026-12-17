"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { getFirebaseInstance, isFirebaseConfigured } from "@/app/utils/firebase";
import { GOOGLE_CALENDAR_EVENTS_SCOPE } from "@/app/utils/googleCalendar";
import {
  signInWithPopup,
  GoogleAuthProvider,
  User as FirebaseUser,
  onAuthStateChanged,
  signOut,
} from "firebase/auth";

export interface UserData {
  uid: string;
  email?: string;
  username?: string;
  phone?: string;
  signupDate: number;
  isPremium: boolean;
  premiumUntil?: number;
  lastActivityDate: number;
  taskHistory: unknown[];
  gcalAutoSync?: boolean;
}

export interface SignInGoogleOptions {
  withCalendar?: boolean;
}

interface StoredGCalToken {
  accessToken: string;
  expiresAt: number;
}

interface AuthContextType {
  user: FirebaseUser | null;
  userData: UserData | null;
  loading: boolean;
  isFirebaseReady: boolean;
  signInWithGoogle: (options?: SignInGoogleOptions) => Promise<FirebaseUser>;
  connectGoogleCalendar: () => Promise<string>;
  disconnectGoogleCalendar: () => void;
  clearExpiredCalendarToken: () => void;
  getGoogleCalendarToken: () => string | null;
  isGoogleCalendarConnected: boolean;
  gcalAutoSync: boolean;
  setGcalAutoSync: (enabled: boolean) => void;
  signOutUser: () => Promise<void>;
  createUserProfile: (
    additionalData?: Partial<UserData>,
    userOverride?: FirebaseUser
  ) => Promise<void>;
  checkFreeTrial: () => boolean;
  checkPremiumAccess: () => boolean;
  activateMonthlyPremium: (userOverride?: FirebaseUser) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TRIAL_DAYS = 7;
const PREMIUM_MONTH_DAYS = 30;
// Conservative 55-minute TTL for Google's 1-hour OAuth2 access tokens
const GCAL_TOKEN_TTL_MS = 55 * 60 * 1000;

const tokenStorageKey = (uid: string) => `zoned_gcal_token_${uid}`;

function readSessionCalendarToken(uid?: string | null): string | null {
  if (typeof window === "undefined" || !uid) return null;
  try {
    const raw = window.sessionStorage.getItem(tokenStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGCalToken;
    if (
      !parsed?.accessToken ||
      typeof parsed.expiresAt !== "number" ||
      Date.now() >= parsed.expiresAt
    ) {
      window.sessionStorage.removeItem(tokenStorageKey(uid));
      return null;
    }
    return parsed.accessToken;
  } catch {
    window.sessionStorage.removeItem(tokenStorageKey(uid));
    return null;
  }
}

function writeSessionCalendarToken(uid: string, accessToken: string): void {
  if (typeof window === "undefined") return;
  try {
    const record: StoredGCalToken = {
      accessToken,
      expiresAt: Date.now() + GCAL_TOKEN_TTL_MS,
    };
    window.sessionStorage.setItem(tokenStorageKey(uid), JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in private mode
  }
}

function clearSessionCalendarToken(uid?: string | null): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    window.sessionStorage.removeItem(tokenStorageKey(uid));
  } catch {
    // Ignore
  }
}

function readStoredUserData(uid: string): UserData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`user_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as UserData;
  } catch {
    try {
      window.localStorage.removeItem(`user_${uid}`);
    } catch {
      // Ignore
    }
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFirebaseReady, setIsFirebaseReady] = useState(false);
  const [calendarConnected, setCalendarConnected] = useState(false);

  useEffect(() => {
    const configured = isFirebaseConfigured();
    const firebaseInstance = getFirebaseInstance();
    setIsFirebaseReady(Boolean(configured && firebaseInstance?.auth));

    if (!firebaseInstance?.auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(firebaseInstance.auth, (authUser) => {
      if (authUser) {
        setUser(authUser);
        const stored = readStoredUserData(authUser.uid);
        if (stored) {
          setUserData(stored);
        } else {
          const initial: UserData = {
            uid: authUser.uid,
            email: authUser.email || undefined,
            phone: authUser.phoneNumber || undefined,
            signupDate: Date.now(),
            isPremium: false,
            lastActivityDate: Date.now(),
            taskHistory: [],
            gcalAutoSync: false,
          };
          setUserData(initial);
          try {
            window.localStorage.setItem(
              `user_${authUser.uid}`,
              JSON.stringify(initial)
            );
          } catch {
            // Ignore
          }
        }
        setCalendarConnected(Boolean(readSessionCalendarToken(authUser.uid)));
      } else {
        setUser(null);
        setUserData(null);
        setCalendarConnected(false);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const createUserProfile = useCallback(
    async (additionalData?: Partial<UserData>, userOverride?: FirebaseUser) => {
      const activeUser = userOverride ?? user;
      if (!activeUser) return;

      const existingData = readStoredUserData(activeUser.uid);

      const baseData: UserData = existingData || {
        uid: activeUser.uid,
        email: activeUser.email || undefined,
        phone: activeUser.phoneNumber || undefined,
        signupDate: Date.now(),
        isPremium: false,
        lastActivityDate: Date.now(),
        taskHistory: [],
        gcalAutoSync: false,
      };

      const updatedUserData: UserData = {
        ...baseData,
        ...additionalData,
        lastActivityDate: Date.now(),
      };

      setUserData(updatedUserData);
      try {
        window.localStorage.setItem(
          `user_${activeUser.uid}`,
          JSON.stringify(updatedUserData)
        );
      } catch {
        // Ignore
      }
    },
    [user]
  );

  const signInWithGoogle = useCallback(
    async (options?: SignInGoogleOptions) => {
      const firebaseInstance = getFirebaseInstance();
      if (!firebaseInstance?.auth) {
        throw new Error(
          "Google Sign-In is not configured yet. Add your Firebase keys in .env.local or Vercel project settings."
        );
      }

      const withCalendar = Boolean(options?.withCalendar);
      const provider = new GoogleAuthProvider();
      if (withCalendar) {
        provider.addScope(GOOGLE_CALENDAR_EVENTS_SCOPE);
      }
      if (user?.email) {
        provider.setCustomParameters({ login_hint: user.email });
      }

      const result = await signInWithPopup(firebaseInstance.auth, provider);
      setUser(result.user);

      let hasCalendarToken = false;
      if (withCalendar) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          writeSessionCalendarToken(result.user.uid, credential.accessToken);
          hasCalendarToken = true;
        }
      }

      setCalendarConnected(
        hasCalendarToken || Boolean(readSessionCalendarToken(result.user.uid))
      );

      await createUserProfile(
        {
          email: result.user.email || undefined,
          ...(hasCalendarToken ? { gcalAutoSync: true } : {}),
        },
        result.user
      );

      return result.user;
    },
    [createUserProfile, user]
  );

  const connectGoogleCalendar = useCallback(async (): Promise<string> => {
    const existing = readSessionCalendarToken(user?.uid);
    if (existing) {
      setCalendarConnected(true);
      await createUserProfile({ gcalAutoSync: true });
      return existing;
    }

    const firebaseInstance = getFirebaseInstance();
    if (!firebaseInstance?.auth) {
      throw new Error(
        "Google Sign-In is not configured yet. Add your Firebase keys in .env.local or Vercel project settings."
      );
    }

    const provider = new GoogleAuthProvider();
    provider.addScope(GOOGLE_CALENDAR_EVENTS_SCOPE);
    if (user?.email) {
      provider.setCustomParameters({
        login_hint: user.email,
        include_granted_scopes: "true",
      });
    }

    const result = await signInWithPopup(firebaseInstance.auth, provider);
    setUser(result.user);

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        "Google Calendar permission was not returned. Please approve Calendar access in the Google prompt."
      );
    }

    writeSessionCalendarToken(result.user.uid, credential.accessToken);
    setCalendarConnected(true);

    await createUserProfile(
      {
        email: result.user.email || undefined,
        gcalAutoSync: true,
      },
      result.user
    );

    return credential.accessToken;
  }, [createUserProfile, user]);

  const clearExpiredCalendarToken = useCallback(() => {
    clearSessionCalendarToken(user?.uid);
    setCalendarConnected(false);
  }, [user]);

  const disconnectGoogleCalendar = useCallback(() => {
    clearSessionCalendarToken(user?.uid);
    setCalendarConnected(false);
    void createUserProfile({ gcalAutoSync: false });
  }, [createUserProfile, user]);

  const getGoogleCalendarToken = useCallback((): string | null => {
    const token = readSessionCalendarToken(user?.uid);
    if (!token && calendarConnected) {
      setCalendarConnected(false);
    }
    return token;
  }, [calendarConnected, user]);

  const setGcalAutoSync = useCallback(
    (enabled: boolean) => {
      void createUserProfile({ gcalAutoSync: enabled });
    },
    [createUserProfile]
  );

  const checkFreeTrial = useCallback((): boolean => {
    if (!userData) return false;
    const daysSinceSignup =
      (Date.now() - userData.signupDate) / (1000 * 60 * 60 * 24);
    return daysSinceSignup < TRIAL_DAYS;
  }, [userData]);

  const checkPremiumAccess = useCallback((): boolean => {
    if (!userData?.isPremium || !userData.premiumUntil) return false;
    return Date.now() < userData.premiumUntil;
  }, [userData]);

  const activateMonthlyPremium = useCallback(
    async (userOverride?: FirebaseUser) => {
      const activeUser = userOverride ?? user;
      if (!activeUser) {
        throw new Error("Please sign in to activate Monthly Pro.");
      }

      const existingData = readStoredUserData(activeUser.uid);

      const baseData: UserData = existingData || {
        uid: activeUser.uid,
        email: activeUser.email || undefined,
        phone: activeUser.phoneNumber || undefined,
        signupDate: Date.now(),
        isPremium: false,
        lastActivityDate: Date.now(),
        taskHistory: [],
        gcalAutoSync: false,
      };

      const premiumUntil =
        Date.now() + PREMIUM_MONTH_DAYS * 24 * 60 * 60 * 1000;

      const updatedUserData: UserData = {
        ...baseData,
        email: activeUser.email || baseData.email,
        isPremium: true,
        premiumUntil,
        lastActivityDate: Date.now(),
      };

      setUserData(updatedUserData);
      try {
        window.localStorage.setItem(
          `user_${activeUser.uid}`,
          JSON.stringify(updatedUserData)
        );
      } catch {
        // Ignore
      }
    },
    [user]
  );

  const signOutUser = useCallback(async () => {
    const uid = user?.uid;
    clearSessionCalendarToken(uid);
    setCalendarConnected(false);

    const firebaseInstance = getFirebaseInstance();
    if (!firebaseInstance?.auth) {
      setUser(null);
      setUserData(null);
      return;
    }

    await signOut(firebaseInstance.auth);
    setUser(null);
    setUserData(null);
  }, [user?.uid]);

  return (
    <AuthContext.Provider
      value={{
        user,
        userData,
        loading,
        isFirebaseReady,
        signInWithGoogle,
        connectGoogleCalendar,
        disconnectGoogleCalendar,
        clearExpiredCalendarToken,
        getGoogleCalendarToken,
        isGoogleCalendarConnected: calendarConnected,
        gcalAutoSync: Boolean(userData?.gcalAutoSync && calendarConnected),
        setGcalAutoSync,
        signOutUser,
        createUserProfile,
        checkFreeTrial,
        checkPremiumAccess,
        activateMonthlyPremium,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
