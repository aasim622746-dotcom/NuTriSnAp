import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

interface UserProfile {
  theme?: 'light' | 'dark';
  displayName?: string;
  email?: string;
  photoURL?: string;
  weight?: number;
  height?: number;
  targetWeight?: number;
  goal?: 'fat_loss' | 'maintenance' | 'muscle_gain';
  trialStartedAt?: any;
  subscriptionStatus?: 'none' | 'active' | 'canceled' | 'past_due';
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  updateProfile: (data: Partial<UserProfile>) => Promise<void>;
  isTrialValid: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  updateProfile: async () => {},
  isTrialValid: false,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const isTrialValid = useMemo(() => {
    if (profile?.subscriptionStatus === 'active') return true;
    if (!profile?.trialStartedAt) return true; // Just in case while loading
    
    const trialStart = profile.trialStartedAt.toDate();
    const trialEnd = new Date(trialStart.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days
    return new Date() < trialEnd;
  }, [profile]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setUser(user);
      if (user) {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (!userDoc.exists()) {
          const newProfile: UserProfile = {
            theme: 'dark', // Default to dark as requested
            displayName: user.displayName || '',
            email: user.email || '',
            photoURL: user.photoURL || '',
            trialStartedAt: new Date(), // Initialize trial
            subscriptionStatus: 'none',
          };
          await setDoc(doc(db, 'users', user.uid), {
            ...newProfile,
            uid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            trialStartedAt: serverTimestamp(), // Use server timestamp for reliable trial logic
          });
          // Refresh profile after setting
          const refreshedDoc = await getDoc(doc(db, 'users', user.uid));
          setProfile(refreshedDoc.data() as UserProfile);
        } else {
          setProfile(userDoc.data() as UserProfile);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const updateProfile = async (data: Partial<UserProfile>) => {
    if (!user) return;
    const userRef = doc(db, 'users', user.uid);
    await setDoc(userRef, {
      ...data,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    setProfile(prev => prev ? { ...prev, ...data } : data as UserProfile);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, updateProfile, isTrialValid }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
