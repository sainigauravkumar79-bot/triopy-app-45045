import React, { useState } from 'react';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';

interface SignUpProps {
  onBackToLogin: () => void;
}

export const SignUp: React.FC<SignUpProps> = ({ onBackToLogin }) => {
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const normalizedEmail = email.trim().toLowerCase();

  const requestOtp = async () => {
    setError(null);
    setMessage(null);

    if (!normalizedEmail.endsWith('@gmail.com')) {
      setError('Please enter a Gmail address before requesting an OTP.');
      return;
    }

    setSendingOtp(true);
    try {
      const response = await fetch('/api/auth/request-signup-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Unable to send OTP.');
      }

      setOtpSent(true);
      setMessage('OTP sent to your Gmail address.');
    } catch (err: any) {
      setError(err.message || 'Unable to send OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!name.trim()) return setError('Name cannot be empty.');
    const ageNum = parseInt(age);
    if (isNaN(ageNum) || ageNum < 10 || ageNum > 100) return setError('Age must be between 10 and 100.');
    if (!normalizedEmail.endsWith('@gmail.com')) return setError('Please sign up with a Gmail address.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (!/^\d{6}$/.test(otp.trim())) return setError('Enter the 6-digit OTP sent to your Gmail address.');
    
    setLoading(true);
    try {
        const otpResponse = await fetch('/api/auth/verify-signup-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, otp: otp.trim() }),
        });
        const otpData = await otpResponse.json().catch(() => ({}));

        if (!otpResponse.ok) {
          throw new Error(otpData.error || 'OTP verification failed.');
        }

        // Create user with a chosen password
        await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        
        // Save user profile to Firestore
        await setDoc(doc(db, 'users', normalizedEmail), { name, age: ageNum, email: normalizedEmail });
        
        alert("Account created successfully. Please log in to continue.");
        onBackToLogin();
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Error creating account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSignUp} className="space-y-4">
      <h1 className="text-3xl font-bold text-center text-indigo-700">TRIOPY</h1>
      <h2 className="text-2xl font-bold mb-6 text-gray-900 text-center">Create Your Account</h2>
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" required className="w-full p-4 border border-gray-200 rounded-2xl" />
      <input type="number" value={age} onChange={(e) => setAge(e.target.value)} placeholder="Age" required className="w-full p-4 border border-gray-200 rounded-2xl" />
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Gmail Address" required className="w-full p-4 border border-gray-200 rounded-2xl" />
      <div className="flex gap-2">
        <input type="text" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit OTP" inputMode="numeric" required className="min-w-0 flex-1 p-4 border border-gray-200 rounded-2xl" />
        <button type="button" onClick={requestOtp} disabled={sendingOtp || !email} className="shrink-0 px-4 py-3 bg-gray-900 text-white rounded-2xl font-semibold hover:bg-gray-800 disabled:opacity-50">{sendingOtp ? 'Sending' : otpSent ? 'Resend' : 'Send OTP'}</button>
      </div>
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 6 chars)" required className="w-full p-4 border border-gray-200 rounded-2xl" />
      <button type="submit" disabled={loading} className="w-full p-4 bg-indigo-600 text-white rounded-2xl font-semibold hover:bg-indigo-700">{loading ? 'Creating...' : 'Create Account'}</button>
      <button type="button" onClick={onBackToLogin} className="w-full p-4 text-gray-600">Back to Login</button>
      {message && <p className="text-gray-600 text-sm text-center">{message}</p>}
      {error && <p className="text-red-500 text-sm text-center">{error}</p>}
    </form>
  );
};
