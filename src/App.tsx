/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Camera, 
  Moon, 
  Sun, 
  History, 
  Plus, 
  LogOut, 
  ChevronRight, 
  TrendingUp, 
  UtensilsCrossed,
  Scale,
  Brain,
  Trash2,
  Loader2,
  Calendar as CalendarIcon,
  ChevronLeft,
  CreditCard,
  CheckCircle2,
  ShieldCheck,
  User as UserIcon,
  Target,
  Check,
  Activity,
  ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { signInWithGoogle, auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, deleteDoc, doc, where, Timestamp } from 'firebase/firestore';

interface Meal {
  id: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  description: string;
  imageUrl: string;
  timestamp: any;
}

const NutritionCard = ({ title, value, unit, color }: { title: string, value: number, unit: string, color: string }) => (
  <div className="bg-white/5 backdrop-blur-md border border-white/10 p-3 rounded-2xl flex flex-col items-center justify-center text-center">
    <span className="text-[10px] text-zinc-400 uppercase tracking-widest mb-1">{title}</span>
    <span className={`text-xl font-bold ${color} tabular-nums`}>{Math.round(value)}</span>
    <span className="text-[8px] text-zinc-500 uppercase tracking-tighter mt-1">{unit}</span>
  </div>
);

const AppContent = () => {
  const { user, profile, updateProfile, loading: authLoading, isTrialValid } = useAuth();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [analyzing, setAnalyzing] = useState(false);
  const [showHistoryView, setShowHistoryView] = useState(false);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [showProfileView, setShowProfileView] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  
  // Profile edit state
  const [editProfile, setEditProfile] = useState({
    weight: profile?.weight || 70,
    height: profile?.height || 170,
    targetWeight: profile?.targetWeight || 65,
    goal: profile?.goal || 'maintenance' as any,
  });

  useEffect(() => {
    if (profile) {
      setEditProfile({
        weight: profile.weight || 70,
        height: profile.height || 170,
        targetWeight: profile.targetWeight || 65,
        goal: profile.goal || 'maintenance' as any,
      });
    }
  }, [profile]);

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      await updateProfile(editProfile);
      setShowProfileView(false);
    } catch (error) {
      alert('Failed to save profile');
    } finally {
      setIsSaving(false);
    }
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubscribe = async () => {
    if (!user) return;
    setSubscriptionLoading(true);
    try {
      const response = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.uid, email: user.email }),
      });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (error) {
      console.error(error);
      alert('Failed to start checkout');
    } finally {
      setSubscriptionLoading(false);
    }
  };

  // ... rest of useMemo and useEffect
  useEffect(() => {
    if (!user) return;
    
    // Calculate 90 days ago
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setDate(threeMonthsAgo.getDate() - 90);
    threeMonthsAgo.setHours(0, 0, 0, 0);

    const q = query(
      collection(db, 'users', user.uid, 'meals'),
      where('timestamp', '>=', Timestamp.fromDate(threeMonthsAgo)),
      orderBy('timestamp', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const mealData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Meal[];
      setMeals(mealData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/meals`);
    });

    return unsubscribe;
  }, [user]);

  // Group meals by date for history view
  const dailyHistory = useMemo(() => {
    const groups: Record<string, { date: Date, calories: number, protein: number, carbs: number, fat: number, mealCount: number }> = {};
    
    meals.forEach(meal => {
      if (!meal.timestamp) return;
      const d = meal.timestamp.toDate();
      const key = d.toLocaleDateString();
      
      if (!groups[key]) {
        groups[key] = { date: d, calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0 };
      }
      
      groups[key].calories += meal.calories;
      groups[key].protein += meal.protein;
      groups[key].carbs += meal.carbs;
      groups[key].fat += meal.fat;
      groups[key].mealCount += 1;
    });

    return Object.values(groups).sort((a, b) => b.date.getTime() - a.date.getTime());
  }, [meals]);

  // Filter meals for the selected date
  const selectedMeals = useMemo(() => {
    return meals.filter(meal => {
      if (!meal.timestamp) return false;
      const mealDate = meal.timestamp.toDate();
      return mealDate.toDateString() === selectedDate.toDateString();
    });
  }, [meals, selectedDate]);

  const selectedTotals = useMemo(() => {
    return selectedMeals.reduce((acc, meal) => ({
      calories: acc.calories + meal.calories,
      protein: acc.protein + meal.protein,
      carbs: acc.carbs + meal.carbs,
      fat: acc.fat + meal.fat,
    }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  }, [selectedMeals]);

  const toggleTheme = () => {
    updateProfile({ theme: profile?.theme === 'dark' ? 'light' : 'dark' });
  };

  const handleCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setAnalyzing(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;

        const response = await fetch('/api/analyze-meal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64 }),
        });

        if (!response.ok) throw new Error('Analysis failed');

        const analysis = await response.json();

        await addDoc(collection(db, 'users', user.uid, 'meals'), {
          ...analysis,
          imageUrl: base64,
          userId: user.uid,
          timestamp: serverTimestamp(),
        });

        // Reset to today if a meal is captured
        setSelectedDate(new Date());
        setShowHistoryView(false);
        setAnalyzing(false);
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error(error);
      setAnalyzing(false);
      alert('Failed to analyze. Please try again.');
    }
  };

  const deleteMeal = async (mealId: string) => {
    if (!user || !confirm('Delete this meal entry?')) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'meals', mealId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/meals/${mealId}`);
    }
  };

  const getWeekDays = () => {
    const days = [];
    for (let i = -3; i <= 3; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      days.push(d);
    }
    return days;
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#050505] flex flex-col items-center justify-center p-6 text-center font-sans text-slate-100">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-sm bg-gradient-to-br from-[#121212] to-[#080808] p-12 rounded-[3rem] border border-white/10 shadow-2xl backdrop-blur-xl"
        >
          <div className="bg-cyan-500/10 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-8 border border-cyan-500/20">
            <UtensilsCrossed className="w-10 h-10 text-cyan-400" />
          </div>
          <h1 className="text-4xl font-bold text-white mb-4 tracking-tight">NutriSnap</h1>
          <p className="text-slate-400 mb-10 max-w-xs mx-auto text-sm">
            Instant AI nutrition tracking with the sweep of your camera.
          </p>
          <button
            onClick={signInWithGoogle}
            className="w-full bg-white text-black font-bold py-4 rounded-2xl flex items-center justify-center gap-3 hover:bg-slate-200 transition-colors"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="Google" />
            Sign in with Google
          </button>
        </motion.div>
      </div>
    );
  }

  if (!isTrialValid) {
    return (
      <div className={`min-h-screen transition-colors duration-300 font-sans flex items-center justify-center p-6 ${profile?.theme === 'dark' ? 'bg-[#050505] text-white' : 'bg-slate-50 text-black'}`}>
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm bg-gradient-to-br from-[#121212] to-[#080808] p-10 rounded-[3rem] border border-white/10 shadow-2xl backdrop-blur-xl text-center"
        >
          <div className="bg-orange-500/20 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-8 border border-orange-500/30">
            <ShieldCheck className="w-10 h-10 text-orange-500" />
          </div>
          <h2 className="text-2xl font-black mb-4 tracking-tight">Trial Expired</h2>
          <p className="text-slate-400 mb-8 text-sm leading-relaxed">
            Your 7-day free trial has concluded. Continue tracking your nutrition with our Pro subscription for just <span className="text-white font-bold">₹49/month</span>.
          </p>
          
          <div className="space-y-3 mb-8 text-left">
            {[
              "Unlimited AI Meal Scans",
              "90-Day Full History",
              "Cross-Device Cloud Sync",
              "Advanced Macro Analytics"
            ].map((feature, i) => (
              <div key={i} className="flex items-center gap-3 text-xs font-bold text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {feature}
              </div>
            ))}
          </div>

          <button
            onClick={handleSubscribe}
            disabled={subscriptionLoading}
            className="w-full bg-cyan-500 text-black font-black py-4 rounded-2xl flex items-center justify-center gap-3 hover:bg-cyan-400 transition-all shadow-[0_0_20px_rgba(34,211,238,0.4)] disabled:opacity-50"
          >
            {subscriptionLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <CreditCard className="w-5 h-5" />
                Subscribe Now (₹49)
              </>
            )}
          </button>

          <div className="mt-8 pt-8 border-t border-white/5 space-y-4">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-600">Secure Payments via Stripe</p>
            <div className="flex flex-wrap justify-center gap-4 opacity-40 grayscale hover:grayscale-0 transition-all duration-500">
              <div className="flex flex-col items-center gap-1">
                <div className="bg-white/10 p-2 rounded-lg border border-white/10">
                  <img src="https://www.vectorlogo.zone/logos/google_pay/google_pay-icon.svg" className="w-6 h-6" alt="GPay" />
                </div>
                <span className="text-[8px] font-bold">GPay</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="bg-white/10 p-2 rounded-lg border border-white/10">
                  <img src="https://static.cdnlogo.com/logos/p/63/phonepe.svg" className="w-6 h-6" alt="PhonePe" />
                </div>
                <span className="text-[8px] font-bold">PhonePe</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="bg-white/10 p-2 rounded-lg border border-white/10">
                  <img src="https://catalog.paytm.com/favicon.ico" className="w-6 h-6" alt="Paytm" />
                </div>
                <span className="text-[8px] font-bold">Paytm</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <div className="bg-white/10 p-2 rounded-lg border border-white/10 flex items-center justify-center">
                  <CreditCard className="w-6 h-6 text-white" />
                </div>
                <span className="text-[8px] font-bold">Cards</span>
              </div>
            </div>
          </div>
          
          <button 
            onClick={() => signOut(auth)}
            className="mt-6 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 hover:text-white transition-colors"
          >
            Sign Out
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen transition-colors duration-300 font-sans ${profile?.theme === 'dark' ? 'bg-[#050505] text-slate-100' : 'bg-slate-50 text-[#050505]'}`}>
      <div className="max-w-md mx-auto min-h-screen flex flex-col relative overflow-hidden bg-gradient-to-br from-[#121212] to-[#080808] border-x border-white/5 pb-24">
        
        {/* Notch decoration */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-36 h-6 bg-[#1a1a1a] rounded-b-2xl z-50 lg:hidden"></div>

        {/* Header */}
        <header className="p-6 pt-10 flex justify-between items-center z-20">
          <div 
            className="cursor-pointer group"
            onClick={() => setShowProfileView(true)}
          >
            <div className="flex items-center gap-1">
              <span className="w-1 h-1 rounded-full bg-cyan-400" />
              <p className="text-[10px] text-slate-400 uppercase tracking-[0.2em] font-black group-hover:text-cyan-400 transition-colors">Profile</p>
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black mt-1 tracking-tight">{profile?.displayName || 'Set Profile'}</h1>
              <ChevronDown className="w-4 h-4 mt-1.5 text-slate-500" />
            </div>
          </div>
          <div className="flex space-x-2">
            <button 
              onClick={() => { setShowHistoryView(!showHistoryView); setShowProfileView(false); }}
              className={`w-10 h-10 rounded-full border flex items-center justify-center backdrop-blur-md transition-colors ${showHistoryView ? 'bg-cyan-500 border-cyan-400 text-black' : 'bg-white/5 border-white/10 text-slate-400'}`}
            >
              <CalendarIcon className="w-4 h-4" />
            </button>
            <button 
              onClick={toggleTheme}
              className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center backdrop-blur-md hover:bg-white/10 transition-colors"
            >
              {profile?.theme === 'dark' ? <Sun className="w-5 h-5 text-orange-400" /> : <Moon className="w-5 h-5 text-blue-400" />}
            </button>
          </div>
        </header>

        <main className="flex-1 px-6 space-y-6 overflow-y-auto">
          {showProfileView ? (
            /* Profile & Goals View */
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-8"
            >
              <div className="flex justify-between items-center px-1">
                <h2 className="text-sm font-black uppercase tracking-widest text-slate-400">Personal Metrics</h2>
                <button 
                  onClick={() => setShowProfileView(false)}
                  className="text-[10px] font-bold text-slate-500 uppercase tracking-widest"
                >
                  Cancel
                </button>
              </div>

              {/* Goal Selector */}
              <div className="space-y-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-4">Primary Goal</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'fat_loss', label: 'Fat Loss', icon: Activity },
                    { id: 'maintenance', label: 'Maintain', icon: Target },
                    { id: 'muscle_gain', label: 'Gain', icon: TrendingUp }
                  ].map((goalOption) => (
                    <button
                      key={goalOption.id}
                      onClick={() => setEditProfile(prev => ({ ...prev, goal: goalOption.id as any }))}
                      className={`flex flex-col items-center justify-center p-4 rounded-3xl border transition-all ${
                        editProfile.goal === goalOption.id 
                        ? 'bg-cyan-500 border-cyan-400 text-black scale-105 shadow-lg shadow-cyan-500/20' 
                        : 'bg-white/5 border-white/10 text-slate-400'
                      }`}
                    >
                      <goalOption.icon className="w-5 h-5 mb-2" />
                      <span className="text-[10px] font-black uppercase">{goalOption.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Metrics Inputs */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-4">Current Weight (kg)</p>
                  <input 
                    type="number" 
                    value={editProfile.weight}
                    onChange={(e) => setEditProfile(prev => ({ ...prev, weight: Number(e.target.value) }))}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-white font-black text-center focus:border-cyan-400 outline-none transition-colors"
                  />
                </div>
                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-4">Height (cm)</p>
                  <input 
                    type="number" 
                    value={editProfile.height}
                    onChange={(e) => setEditProfile(prev => ({ ...prev, height: Number(e.target.value) }))}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-white font-black text-center focus:border-cyan-400 outline-none transition-colors"
                  />
                </div>
                <div className="space-y-3 col-span-2">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-4">Target Weight (kg)</p>
                  <input 
                    type="number" 
                    value={editProfile.targetWeight}
                    onChange={(e) => setEditProfile(prev => ({ ...prev, targetWeight: Number(e.target.value) }))}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-white font-black text-center focus:border-cyan-400 outline-none transition-colors"
                  />
                </div>
              </div>

              {/* Save Button */}
              <div className="pt-4">
                <button
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="w-full bg-white text-black font-black py-4 rounded-3xl flex items-center justify-center gap-3 hover:bg-slate-200 transition-all shadow-xl disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <Check className="w-5 h-5" />
                      Save Profile
                    </>
                  )}
                </button>
                
                <button 
                  onClick={() => signOut(auth)}
                  className="w-full mt-6 flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-red-400/50 hover:text-red-400 transition-colors"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out Account
                </button>
              </div>
            </motion.div>
          ) : showHistoryView ? (
            /* History Over 3 Months */
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="flex justify-between items-center px-1">
                <h2 className="text-sm font-black uppercase tracking-widest text-slate-400">90 Day Trends</h2>
                <span className="text-[10px] font-bold text-cyan-400 px-2 py-0.5 rounded-full bg-cyan-400/10 uppercase tracking-tighter">Day Wise View</span>
              </div>
              
              <div className="space-y-3">
                {dailyHistory.length === 0 ? (
                  <div className="py-20 text-center text-slate-500">No history found. Start scanning!</div>
                ) : dailyHistory.map((day) => (
                  <button
                    key={day.date.toLocaleDateString()}
                    onClick={() => {
                      setSelectedDate(day.date);
                      setShowHistoryView(false);
                    }}
                    className="w-full bg-white/5 border border-white/10 rounded-[2rem] p-4 flex items-center justify-between group hover:bg-white/10 transition-all"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex flex-col items-center justify-center">
                        <span className="text-[10px] font-black uppercase text-orange-500 opacity-70">
                          {day.date.toLocaleDateString(undefined, { month: 'short' })}
                        </span>
                        <span className="text-lg font-black text-white leading-none">
                          {day.date.getDate()}
                        </span>
                      </div>
                      <div className="text-left">
                        <p className="text-sm font-black text-slate-100">{Math.round(day.calories)} kcal</p>
                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                          {day.mealCount} Scans • P:{day.protein}g C:{day.carbs}g
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-cyan-400 transition-colors" />
                  </button>
                ))}
              </div>
            </motion.div>
          ) : (
            <>
              {/* Date Navigation */}
              <section className="flex items-center gap-2 overflow-x-auto pb-2 -mx-6 px-6 no-scrollbar">
                {getWeekDays().map((date, idx) => {
                  const isSelected = date.toDateString() === selectedDate.toDateString();
                  const isToday = date.toDateString() === new Date().toDateString();
                  return (
                    <button
                      key={idx}
                      onClick={() => setSelectedDate(date)}
                      className={`flex flex-col items-center justify-center min-w-[50px] aspect-[1/1.2] rounded-2xl transition-all ${
                        isSelected 
                        ? 'bg-cyan-500 text-black font-black scale-105 shadow-[0_0_20px_rgba(34,211,238,0.3)]' 
                        : 'bg-white/5 border border-white/10 text-slate-400'
                      }`}
                    >
                      <span className={`text-[8px] uppercase tracking-widest ${isSelected ? 'opacity-70' : 'opacity-40'}`}>
                        {date.toLocaleDateString(undefined, { weekday: 'short' })}
                      </span>
                      <span className="text-base">
                        {date.getDate()}
                      </span>
                      {isToday && !isSelected && (
                        <div className="w-1 h-1 rounded-full bg-cyan-400 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </section>

              {/* Day Vision (Big Totals) */}
              <section className="bg-white/5 backdrop-blur-md border border-white/10 rounded-[2.5rem] p-6 relative overflow-hidden group shadow-2xl">
                <div className="absolute -top-10 -right-10 w-40 h-40 bg-orange-500/10 rounded-full blur-[80px]" />
                <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-cyan-500/10 rounded-full blur-[80px]" />
                
                <div className="relative z-10 space-y-6">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.2em] mb-1">Current Energy</p>
                      <p className="text-5xl font-black text-white tabular-nums tracking-tighter">
                        {Math.round(selectedTotals.calories)}
                        <span className="text-xl text-slate-500 font-bold ml-2">kcal</span>
                      </p>
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
                      <TrendingUp className="w-6 h-6 text-emerald-400 opacity-60" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <NutritionCard title="Protein" value={selectedTotals.protein} unit="grams" color="text-emerald-400" />
                    <NutritionCard title="Carbs" value={selectedTotals.carbs} unit="grams" color="text-blue-400" />
                    <NutritionCard title="Fats" value={selectedTotals.fat} unit="grams" color="text-purple-400" />
                  </div>
                </div>
              </section>

              {/* Weight Progress Card */}
              {profile?.weight && profile?.targetWeight && (
                <section className="bg-gradient-to-br from-indigo-500/10 to-purple-500/10 border border-white/10 rounded-[2rem] p-6 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
                      <Scale className="w-6 h-6 text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Goal Progress</p>
                      <p className="text-sm font-black text-white">
                        {profile.weight} kg <span className="text-slate-500 mx-1">→</span> {profile.targetWeight} kg
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-black text-indigo-400">
                      {Math.abs(profile.weight - profile.targetWeight).toFixed(1)}
                    </div>
                    <div className="text-[8px] font-black uppercase tracking-tighter text-slate-500">kg to go</div>
                  </div>
                </section>
              )}

              {/* Scans for Selected Day */}
              <section className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-black flex items-center gap-2 uppercase tracking-widest text-slate-400">
                    Day Log
                  </h3>
                  <span className="text-[10px] text-zinc-600 font-bold">
                    {selectedMeals.length} Total Entries
                  </span>
                </div>

                <div className="space-y-3">
                  <AnimatePresence mode="popLayout">
                    {selectedMeals.length === 0 ? (
                      <div className="text-center py-12 bg-white/5 border border-white/10 border-dashed rounded-[2.5rem] text-slate-600">
                        <Camera className="w-8 h-8 mx-auto mb-3 opacity-20" />
                        <p className="text-[10px] font-bold uppercase tracking-widest">No captures for this day</p>
                      </div>
                    ) : selectedMeals.map((meal) => (
                      <motion.div
                        key={meal.id}
                        layout
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        className="bg-white/5 backdrop-blur-sm border border-white/10 rounded-[2rem] p-4 flex items-center space-x-4 group relative overflow-hidden"
                      >
                        <div className="w-16 h-16 bg-slate-800 rounded-2xl overflow-hidden shrink-0 border border-white/10 relative">
                          <img src={meal.imageUrl} alt="Meal" className="w-full h-full object-cover" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-black text-slate-100 truncate pr-4">{meal.description}</p>
                          <div className="flex gap-2 mt-1">
                            <p className="text-[10px] text-emerald-400 font-black tracking-tighter uppercase">P: {meal.protein}g</p>
                            <p className="text-[10px] text-blue-400 font-black tracking-tighter uppercase">C: {meal.carbs}g</p>
                            <p className="text-[10px] text-slate-500 font-bold">• {meal.calories} kcal</p>
                          </div>
                        </div>
                        
                        <button 
                          onClick={() => deleteMeal(meal.id)}
                          className="absolute top-2 right-2 p-1.5 rounded-full bg-red-400/10 text-red-400/50 hover:text-red-400 hover:bg-red-400/20 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </section>
            </>
          )}
        </main>

        {/* Tab Bar Navigation */}
        <div className="h-20 border-t border-white/10 bg-black/60 backdrop-blur-3xl rounded-t-[2.5rem] px-8 flex justify-between items-center z-40 fixed bottom-0 left-0 right-0 max-w-md mx-auto">
          <button 
            onClick={() => { setShowHistoryView(false); setShowProfileView(false); setSelectedDate(new Date()); }}
            className={`transition-colors ${!showHistoryView && !showProfileView && selectedDate.toDateString() === new Date().toDateString() ? 'text-cyan-400' : 'text-slate-500 hover:text-white'}`}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
          </button>
          
          <button 
            onClick={() => { setShowHistoryView(true); setShowProfileView(false); }}
            className={`transition-colors ${showHistoryView ? 'text-cyan-400' : 'text-slate-500 hover:text-white'}`}
          >
            <History width="24" height="24" strokeWidth="2.5" />
          </button>

          <div className="relative">
            <div className="absolute inset-0 bg-cyan-500 blur-2xl opacity-20" />
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => fileInputRef.current?.click()}
              disabled={analyzing}
              className="relative w-16 h-16 bg-gradient-to-br from-cyan-400 to-blue-600 rounded-full shadow-[0_0_30px_rgba(34,211,238,0.4)] flex items-center justify-center -translate-y-8 border-4 border-[#080808] disabled:from-slate-700 disabled:to-slate-800"
            >
              <Camera width="28" height="28" stroke="white" strokeWidth="3" />
            </motion.button>
          </div>
          
          <button 
            onClick={() => { setShowProfileView(true); setShowHistoryView(false); }}
            className={`transition-colors ${showProfileView ? 'text-cyan-400' : 'text-slate-500 hover:text-white'}`}
          >
            <UserIcon width="24" height="24" strokeWidth="2.5" />
          </button>
        </div>

        <input 
          type="file" 
          accept="image/*" 
          capture="environment" 
          className="hidden" 
          ref={fileInputRef}
          onChange={handleCapture}
        />

        {/* Sync Status Label */}
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 text-slate-600 text-[10px] flex items-center space-x-2 font-black uppercase tracking-[0.2em] opacity-30 z-0">
          <div className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></div>
          <span>Cloud Pulse Active</span>
        </div>

        {/* Vision Glow Overlay when analyzing */}
        <AnimatePresence>
          {analyzing && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center"
            >
              <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
              <div className="relative flex flex-col items-center">
                <div className="w-64 h-64 relative bg-cyan-500/5 rounded-3xl overflow-hidden border border-cyan-500/20 shadow-[0_0_80px_rgba(34,211,238,0.15)]">
                  <div className="absolute inset-0 border-2 border-cyan-400/30 rounded-3xl" />
                  <motion.div 
                    animate={{ top: ['0%', '100%', '0%'] }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                    className="absolute left-0 right-0 h-1 bg-cyan-400 shadow-[0_0_30px_rgba(34,211,238,1)] z-10"
                  />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Brain className="w-12 h-12 text-cyan-400/30 animate-pulse" />
                  </div>
                </div>
                <div className="mt-10 flex flex-col items-center gap-3">
                  <span className="text-xs font-black tracking-[0.5em] uppercase text-cyan-400 animate-pulse">Gemini Analysis</span>
                  <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest opacity-70">Mapping Molecular Nutrition...</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
