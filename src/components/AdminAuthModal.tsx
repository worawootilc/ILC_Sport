import React, {useCallback, useEffect, useState} from 'react';
import {
  AlertTriangle,
  LogIn,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {User} from 'firebase/auth';
import {
  PRIMARY_ADMIN_EMAIL,
  addAdminEmail,
  listAdditionalAdmins,
  removeAdminEmail,
  type AdminUserRecord,
} from '../firebase';

interface AdminAuthModalProps {
  open: boolean;
  user: User | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  authLoading: boolean;
  authError: string | null;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  user,
  isAdmin,
  isPrimaryAdmin,
  authLoading,
  authError,
  onClose,
  onSignIn,
  onSignOut,
}) => {
  const [adminList, setAdminList] = useState<AdminUserRecord[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);

  const loadAdmins = useCallback(async () => {
    if (!isPrimaryAdmin) return;
    setLoadingAdmins(true);
    setManageError(null);
    try {
      const items = await listAdditionalAdmins();
      setAdminList(items);
    } catch {
      setManageError('ไม่สามารถโหลดรายชื่อ Admin เพิ่มเติมได้');
    } finally {
      setLoadingAdmins(false);
    }
  }, [isPrimaryAdmin]);

  useEffect(() => {
    if (open && isPrimaryAdmin) {
      void loadAdmins();
    }
  }, [open, isPrimaryAdmin, loadAdmins]);

  if (!open) return null;

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setManageError(null);
    setSubmittingEmail(true);
    try {
      await addAdminEmail(newAdminEmail);
      setNewAdminEmail('');
      await loadAdmins();
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'เพิ่มสิทธิ์ Admin ไม่สำเร็จ');
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleRemoveAdmin = async (adminId: string) => {
    setManageError(null);
    try {
      await removeAdminEmail(adminId);
      await loadAdmins();
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'ลบสิทธิ์ Admin ไม่สำเร็จ');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-lg">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
            <h2 id="admin-modal-title" className="text-lg font-bold text-slate-900">
              สิทธิ์ผู้ดูแลระบบ (Admin)
            </h2>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {!user ? (
            <>
              <p className="text-base text-slate-600 leading-relaxed">
                หน้า <strong>สรุปผล</strong> และ <strong>สรุปรายคน</strong> เปิดให้เฉพาะ Admin เข้าดูได้
                กรุณาเข้าสู่ระบบด้วยบัญชี Google ของผู้ดูแลระบบ
              </p>
              <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
                หากเปิดผ่านแอป LINE / Messenger หรือโหมดไม่ระบุตัวตนแล้วติดปัญหา sessionStorage
                ให้กดเปิดลิงก์ในแอป Chrome หรือ Safari ปกติแทนครับ
              </p>
              {authError && (
                <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-800">
                  <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onSignIn()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  {authLoading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
                </button>
              </div>
            </>
          ) : !isAdmin ? (
            <>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-1.5">
                <p className="text-base font-semibold text-amber-900">
                  บัญชีนี้ยังไม่มีสิทธิ์เข้าดูหน้าสรุปผล
                </p>
                <p className="text-sm text-amber-800">
                  เข้าสู่ระบบอยู่ด้วย: <span className="font-medium">{user.email}</span>
                </p>
                <p className="text-sm text-amber-800">
                  กรุณาเปลี่ยนเป็นบัญชี Admin ({PRIMARY_ADMIN_EMAIL}) หรือให้ Admin หลักเพิ่มอีเมลของคุณ
                </p>
              </div>
              {authError && (
                <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-800">
                  <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}
              <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <LogOut className="w-4 h-4" />
                  ออกจากระบบ
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onSignIn()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                >
                  <LogIn className="w-4 h-4" />
                  เปลี่ยนบัญชี Google
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-emerald-900">
                    ยืนยันสิทธิ์ Admin แล้ว
                  </div>
                  <div className="text-sm text-emerald-800 truncate">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-emerald-200 text-sm font-medium text-emerald-900 hover:bg-emerald-100/50 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                  ออกจากระบบ
                </button>
              </div>

              {isPrimaryAdmin && (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      เพิ่มอีเมล Admin ร่วม (ไม่บังคับ)
                    </h3>
                    <p className="text-sm text-slate-500 mt-0.5">
                      ผู้ที่มีอีเมลในรายการนี้จะสามารถเข้าดูหน้า สรุปผล และ สรุปรายคน ได้
                    </p>
                  </div>

                  <form onSubmit={(e) => void handleAddAdmin(e)} className="flex gap-2">
                    <input
                      type="email"
                      value={newAdminEmail}
                      onChange={(e) => {
                        setNewAdminEmail(e.target.value);
                        setManageError(null);
                      }}
                      placeholder="name@example.com"
                      className="flex-1 h-11 px-3.5 rounded-lg border border-slate-300 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                    />
                    <button
                      type="submit"
                      disabled={submittingEmail || !newAdminEmail.trim()}
                      className="inline-flex items-center gap-1.5 h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-semibold whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      {submittingEmail ? 'กำลังเพิ่ม...' : 'เพิ่ม Admin'}
                    </button>
                  </form>

                  {manageError && (
                    <p className="text-sm text-red-600 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {manageError}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                      <span className="font-medium text-slate-800">{PRIMARY_ADMIN_EMAIL}</span>
                      <span className="text-xs font-semibold text-indigo-700">Admin หลัก</span>
                    </div>
                    {loadingAdmins ? (
                      <p className="text-sm text-slate-500 px-1 py-1">กำลังโหลดรายชื่อ...</p>
                    ) : (
                      adminList.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm"
                        >
                          <span className="text-slate-800 truncate">{item.email}</span>
                          <button
                            type="button"
                            aria-label={`ลบสิทธิ์ ${item.email}`}
                            onClick={() => void handleRemoveAdmin(item.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
