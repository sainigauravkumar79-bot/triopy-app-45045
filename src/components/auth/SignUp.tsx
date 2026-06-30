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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Name cannot be empty.');
    const ageNum = parseInt(age);
    if (isNaN(ageNum) || ageNum < 10 || ageNum > 100) return setError('Age must be between 10 and 100.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    
    setLoading(true);
    try {
        // Create user with a chosen password
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        
        // Save user profile to Firestore
        await setDoc(doc(db, 'users', credential.user.uid), {
          name,
          age: ageNum,
          email,
          createdAt: new Date().toISOString(),
        }, { merge: true });
        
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
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 6 chars)" required className="w-full p-4 border border-gray-200 rounded-2xl" />
      <button type="submit" disabled={loading} className="w-full p-4 bg-indigo-600 text-white rounded-2xl font-semibold hover:bg-indigo-700">{loading ? 'Creating...' : 'Create Account'}</button>
      <button type="button" onClick={onBackToLogin} className="w-full p-4 text-gray-600">Back to Login</button>
      {error && <p className="text-red-500 text-sm text-center">{error}</p>}
    </form>
  );
};
