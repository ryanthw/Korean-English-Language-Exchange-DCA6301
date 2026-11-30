import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { Mail, Lock, Eye, EyeOff, UserPlus, User } from 'lucide-react';
import axios from 'axios';
import { registerApi } from '@/api/authApi';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ThemeSwitcher } from './ThemeSwitcher';

export function Register() {
  const { t } = useLanguage();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    agreeToTerms: false,
  });
  const [errMsg, setErrMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const { setUserId } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    if (formData.password !== formData.confirmPassword) {
      setErrMsg(t('Passwords do not match', '비밀번호가 일치하지 않습니다'));
      return;
    }
    if (!formData.agreeToTerms) {
      setErrMsg(t('Please agree to the terms and conditions', '이용약관에 동의해주세요'));
      return;
    }
    // A one-word name (e.g. 김민수) is sent as a first name with an empty last name.
    const fullName = formData.name.trim();
    const parts = fullName.split(/\s+/).filter(Boolean);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ');
    setSubmitting(true);
    try {
      const data = await registerApi(
        firstName,
        lastName,
        formData.email.trim(),
        formData.password
      );
      if (data.errorCode !== 0 || data.id == null) {
        // The only error the server answers with 200 is an email that is already registered.
        setErrMsg(t(
          'An account with this email already exists. Try signing in instead.',
          '이미 이 이메일로 가입된 계정이 있어요. 로그인해 보세요.'
        ));
        return;
      }
      setUserId(String(data.id));
      navigate('/create-profile', { replace: true });
    } catch (err: unknown) {
      console.error('register failed:', err);
      if (axios.isAxiosError(err) && !err.response) {
        setErrMsg(t(
          "Can't reach the server. Check your connection and try again.",
          '서버에 연결할 수 없어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
        ));
      } else if (axios.isAxiosError(err) && err.response?.status === 400) {
        setErrMsg(t('Please check your details and try again.', '입력한 정보를 확인하고 다시 시도해 주세요.'));
      } else {
        setErrMsg(t('Something went wrong. Please try again.', '문제가 발생했어요. 다시 시도해 주세요.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative size-full flex overflow-y-auto p-6 bg-gradient-to-br from-accent-purple-soft via-accent-gold-soft to-accent-blue-soft">
      <ThemeSwitcher className="absolute top-3 right-3 z-10" />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="m-auto w-full max-w-md"
      >
        <div className="text-center mb-8">
          <div className="text-6xl mb-4">✨</div>
          <h1 className="text-3xl font-bold text-foreground mb-2">
            {t('Create Account', '계정 만들기')}
          </h1>
          <p className="text-muted-foreground">
            {t('Start your language learning adventure', '언어 학습 모험을 시작하세요')}
          </p>
        </div>

        <div className="bg-card rounded-2xl border border-border p-8 shadow-lg">
          <form onSubmit={handleSubmit} className="space-y-4">
            {errMsg ? (
              <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                {errMsg}
              </div>
            ) : null}
            <div>
              <label htmlFor="register-name" className="block text-sm font-medium text-foreground mb-2">
                {t('Full Name', '이름')}
              </label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  id="register-name"
                  type="text"
                  autoComplete="name"
                  maxLength={100}
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder={t('Enter your name', '이름을 입력하세요')}
                  className="w-full pl-12 pr-4 py-3 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-purple"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="register-email" className="block text-sm font-medium text-foreground mb-2">
                {t('Email', '이메일')}
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder={t('Enter your email', '이메일을 입력하세요')}
                  className="w-full pl-12 pr-4 py-3 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-purple"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="register-password" className="block text-sm font-medium text-foreground mb-2">
                {t('Password', '비밀번호')}
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  aria-describedby="register-password-hint"
                  value={formData.password}
                  onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder={t('Create a password', '비밀번호 생성')}
                  className="w-full pl-12 pr-12 py-3 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-purple"
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t('Hide password', '비밀번호 숨기기') : t('Show password', '비밀번호 보기')}
                  aria-pressed={showPassword}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
              <p id="register-password-hint" className="text-xs text-muted-foreground mt-1">
                {t('Must be at least 8 characters', '최소 8자 이상이어야 합니다')}
              </p>
            </div>

            <div>
              <label htmlFor="register-confirm-password" className="block text-sm font-medium text-foreground mb-2">
                {t('Confirm Password', '비밀번호 확인')}
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  id="register-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={formData.confirmPassword}
                  onChange={(e) => setFormData((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                  placeholder={t('Confirm your password', '비밀번호 확인')}
                  className="w-full pl-12 pr-12 py-3 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-purple"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? t('Hide password', '비밀번호 숨기기') : t('Show password', '비밀번호 보기')}
                  aria-pressed={showConfirmPassword}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <input
                type="checkbox"
                id="terms"
                checked={formData.agreeToTerms}
                onChange={(e) => setFormData((prev) => ({ ...prev, agreeToTerms: e.target.checked }))}
                aria-label={t('I agree to the Terms of Service and Privacy Policy', '이용약관 및 개인정보처리방침에 동의합니다')}
                className="mt-1 rounded border-border"
              />
              {/* The links sit outside the <label> so opening one doesn't tick the box (task 074).
                  They open in a new tab so the half-filled form isn't lost. */}
              <p className="text-sm text-muted-foreground">
                <label htmlFor="terms">{t('I agree to the', '다음에 동의합니다')}</label>{' '}
                <Link to="/terms" target="_blank" rel="noopener noreferrer" className="text-accent-purple hover:underline">
                  {t('Terms of Service', '이용약관')}
                </Link>{' '}
                {t('and', '및')}{' '}
                <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-accent-purple hover:underline">
                  {t('Privacy Policy', '개인정보처리방침')}
                </Link>
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
              className="w-full bg-gradient-to-r from-accent-purple to-accent-blue text-accent-blue-foreground py-4 rounded-lg font-medium hover:from-accent-purple/90 hover:to-accent-blue/90 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <UserPlus className="w-5 h-5" />
              {submitting ? t('Creating account…', '계정 만드는 중…') : t('Create Account', '계정 만들기')}
            </button>
          </form>

          <p className="text-center text-sm text-muted-foreground mt-6">
            {t('Already have an account?', '이미 계정이 있으신가요?')}{' '}
            <Link to="/login" className="text-accent-purple font-medium hover:underline">
              {t('Sign in', '로그인')}
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
}
