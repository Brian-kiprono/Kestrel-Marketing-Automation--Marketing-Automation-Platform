import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { BRAND, ROLE_PERMISSIONS } from '../config/brand';
import { createDemoDataset, type WorkspaceDataset } from '../data/demoSeed';
import {
  OperationType,
  auth,
  createUserWithEmailAndPassword,
  db,
  googleAuthProvider,
  handleFirestoreError,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  testFirestoreConnection,
  updateProfile,
} from '../lib/firebase';
import { evaluateLeadScore } from '../services/leadScoringEngine';
import { evaluateSegmentMembers } from '../services/segmentEngine';
import {
  createEnrollmentJob,
  processDueWorkflowJobs,
} from '../services/workflowEngine';
import type {
  ActivityLog,
  AutomationJob,
  Campaign,
  Company,
  Contact,
  EmailEvent,
  EmailTemplate,
  FormSubmission,
  Invitation,
  LandingPage,
  LeadScoreHistory,
  LeadScoringRule,
  MarketingForm,
  MediaAsset,
  NotificationItem,
  Organization,
  OrganizationMember,
  PropertyDefinition,
  ProviderStatus,
  Role,
  Segment,
  SuppressionRecord,
  UserMembership,
  Workflow,
  WorkflowExecution,
  WorkspaceEnvironmentMode,
} from '../types/domain';

const DEMO_STORAGE_KEY = 'kestrel_demo_workspace_v1';

const DEFAULT_PROVIDERS: ProviderStatus = {
  emailProvider: 'simulation',
  resendConfigured: false,
  sendgridConfigured: false,
  geminiConfigured: false,
  webhookSigningConfigured: false,
  stripeConfigured: false,
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return base || `org-${Date.now()}`;
}

function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapDoc<T>(id: string, data: DocumentData): T {
  const copy: Record<string, unknown> = { ...data, id };
  if ('createdAt' in copy) copy.createdAt = normalizeTimestamp(copy.createdAt);
  if ('updatedAt' in copy) copy.updatedAt = normalizeTimestamp(copy.updatedAt);
  if ('expiresAt' in copy) copy.expiresAt = normalizeTimestamp(copy.expiresAt);
  return copy as T;
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface WorkspaceContextValue {
  mode: WorkspaceEnvironmentMode;
  setMode: (mode: WorkspaceEnvironmentMode) => void;
  authReady: boolean;
  user: User | null;
  memberships: UserMembership[];
  activeOrgId: string | null;
  currentRole: Role;
  dataset: WorkspaceDataset | null;
  loadingData: boolean;
  dataError: string | null;
  providers: ProviderStatus;
  toasts: ToastMessage[];
  notifyToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  resetDemoData: () => void;
  reloadWorkspace: () => Promise<void>;

  // Auth actions
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;

  // Organization & team actions
  createOrganization: (name: string) => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  acceptInvitation: (orgId: string, invitationId: string) => Promise<void>;
  updateOrganizationSettings: (patch: Partial<Organization>) => Promise<void>;
  inviteTeamMember: (email: string, role: Exclude<Role, 'owner'>) => Promise<void>;
  updateMemberRole: (memberUid: string, role: Exclude<Role, 'owner'>) => Promise<void>;
  removeMember: (memberUid: string) => Promise<void>;

  // CRM actions
  saveContact: (input: Omit<Contact, 'id' | 'orgId' | 'leadScore' | 'qualificationStatus'> & { id?: string }) => Promise<Contact>;
  deleteContact: (contactId: string) => Promise<void>;
  importContactsBulk: (rows: Array<Partial<Contact>>) => Promise<number>;
  saveCompany: (input: Omit<Company, 'id' | 'orgId'> & { id?: string }) => Promise<void>;
  savePropertyDefinition: (input: Omit<PropertyDefinition, 'id' | 'orgId'>) => Promise<void>;

  // Segmentation
  saveSegment: (input: Omit<Segment, 'id' | 'orgId' | 'contactCount' | 'createdBy'> & { id?: string }) => Promise<void>;
  deleteSegment: (segmentId: string) => Promise<void>;

  // Campaigns & Templates
  saveCampaign: (input: Omit<Campaign, 'id' | 'orgId' | 'createdBy' | 'stats'> & { id?: string; stats?: Campaign['stats'] }) => Promise<Campaign>;
  duplicateCampaign: (campaignId: string) => Promise<void>;
  deleteCampaign: (campaignId: string) => Promise<void>;
  dispatchCampaign: (campaignId: string, options?: { forceSimulation?: boolean }) => Promise<void>;
  saveEmailTemplate: (input: Omit<EmailTemplate, 'id' | 'orgId' | 'createdBy'> & { id?: string }) => Promise<void>;
  addSuppression: (email: string, reason: SuppressionRecord['reason'], source: string) => Promise<void>;

  // Workflows & Execution Engine
  saveWorkflow: (input: Omit<Workflow, 'id' | 'orgId' | 'createdBy' | 'stats'> & { id?: string; stats?: Workflow['stats'] }) => Promise<Workflow>;
  enrollContactInWorkflow: (workflowId: string, contactId: string) => Promise<void>;
  runWorkflowWorker: (options?: { ignoreDelays?: boolean }) => Promise<number>;

  // Lead Scoring
  saveLeadScoringRule: (input: Omit<LeadScoringRule, 'id' | 'orgId'> & { id?: string }) => Promise<void>;
  deleteLeadScoringRule: (ruleId: string) => Promise<void>;
  recomputeAllLeadScores: () => Promise<void>;

  // Forms & Landing Pages
  saveForm: (input: Omit<MarketingForm, 'id' | 'orgId' | 'submissionCount'> & { id?: string }) => Promise<void>;
  submitMarketingForm: (formId: string, payload: { email: string; consentGranted: boolean; fields: Record<string, string | boolean> }) => Promise<void>;
  saveLandingPage: (input: Omit<LandingPage, 'id' | 'orgId' | 'views'> & { id?: string }) => Promise<void>;

  // Media & Notifications
  addMediaAsset: (input: Omit<MediaAsset, 'id' | 'orgId' | 'uploadedBy' | 'createdAt'>) => Promise<void>;
  deleteMediaAsset: (assetId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<WorkspaceEnvironmentMode>('demo');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [prodDataset, setProdDataset] = useState<WorkspaceDataset | null>(null);
  const [demoDataset, setDemoDataset] = useState<WorkspaceDataset>(() => {
    try {
      const saved = sessionStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as WorkspaceDataset;
    } catch {
      // Fallback to fresh demo seed
    }
    return createDemoDataset();
  });
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderStatus>(DEFAULT_PROVIDERS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notifyToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist isolated Demo Sandbox state in sessionStorage
  useEffect(() => {
    if (mode === 'demo') {
      try {
        sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoDataset));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [demoDataset, mode]);

  // Fetch server provider configuration status
  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.providers) {
          setProviders(data.providers as ProviderStatus);
        }
      })
      .catch(() => {
        // Ignore transient offline health probe
      });
  }, []);

  // Test Firestore connectivity & watch Firebase Auth
  useEffect(() => {
    testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const loadProductionMemberships = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) {
      setMemberships([]);
      setActiveOrgId(null);
      setProdDataset(null);
      return;
    }

    const userPath = `users/${firebaseUser.uid}`;
    try {
      const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
      let preferredOrgId: string | null = null;
      if (!userSnap.exists()) {
        await setDoc(doc(db, 'users', firebaseUser.uid), {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Member',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        preferredOrgId = (userSnap.data().activeOrgId as string | undefined) || null;
      }

      const memPath = `users/${firebaseUser.uid}/memberships`;
      const memSnap = await getDocs(query(collection(db, memPath), limit(50)));
      const list = memSnap.docs.map((d) => mapDoc<UserMembership>(d.id, d.data()));
      setMemberships(list);

      if (list.length > 0) {
        const chosen = list.some((m) => m.orgId === preferredOrgId)
          ? preferredOrgId
          : list[0].orgId;
        setActiveOrgId(chosen);
      } else {
        setActiveOrgId(null);
        setProdDataset(null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, userPath);
    }
  }, []);

  const loadOrganizationData = useCallback(async (orgId: string) => {
    setLoadingData(true);
    setDataError(null);
    const orgRef = `organizations/${orgId}`;
    try {
      const orgSnap = await getDoc(doc(db, 'organizations', orgId));
      if (!orgSnap.exists()) {
        throw new Error('Organization workspace could not be found.');
      }
      const organization = mapDoc<Organization>(orgSnap.id, orgSnap.data());

      const fetchSub = async <T,>(sub: string): Promise<T[]> => {
        const path = `${orgRef}/${sub}`;
        try {
          const snap = await getDocs(query(collection(db, path), limit(100)));
          return snap.docs.map((d) => mapDoc<T>(d.id, d.data()));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      };

      const [
        members,
        invitations,
        companies,
        contacts,
        propertyDefinitions,
        segments,
        emailTemplates,
        campaigns,
        emailEvents,
        suppressionList,
        workflows,
        automationJobs,
        workflowExecutions,
        leadScoringRules,
        leadScoreHistory,
        forms,
        formSubmissions,
        landingPages,
        assets,
        notifications,
        activityLogs,
      ] = await Promise.all([
        fetchSub<OrganizationMember>('members'),
        fetchSub<Invitation>('invitations'),
        fetchSub<Company>('companies'),
        fetchSub<Contact>('contacts'),
        fetchSub<PropertyDefinition>('propertyDefinitions'),
        fetchSub<Segment>('segments'),
        fetchSub<EmailTemplate>('emailTemplates'),
        fetchSub<Campaign>('campaigns'),
        fetchSub<EmailEvent>('emailEvents'),
        fetchSub<SuppressionRecord>('suppressionList'),
        fetchSub<Workflow>('workflows'),
        fetchSub<AutomationJob>('automationJobs'),
        fetchSub<WorkflowExecution>('workflowExecutions'),
        fetchSub<LeadScoringRule>('leadScoringRules'),
        fetchSub<LeadScoreHistory>('leadScoreHistory'),
        fetchSub<MarketingForm>('forms'),
        fetchSub<FormSubmission>('formSubmissions'),
        fetchSub<LandingPage>('landingPages'),
        fetchSub<MediaAsset>('assets'),
        fetchSub<NotificationItem>('notifications'),
        fetchSub<ActivityLog>('activityLogs'),
      ]);

      setProdDataset({
        organization,
        members,
        invitations,
        companies,
        contacts,
        propertyDefinitions,
        segments,
        emailTemplates,
        campaigns,
        emailEvents,
        suppressionList,
        workflows,
        automationJobs,
        workflowExecutions,
        leadScoringRules,
        leadScoreHistory,
        forms,
        formSubmissions,
        landingPages,
        assets,
        notifications,
        activityLogs,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load workspace records.';
      setDataError(msg);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== 'production') return;
    if (!authReady) return;
    if (!user) {
      setMemberships([]);
      setActiveOrgId(null);
      setProdDataset(null);
      return;
    }
    loadProductionMemberships(user).catch((err) => {
      setDataError(err instanceof Error ? err.message : 'Failed to load user workspaces.');
    });
  }, [authReady, loadProductionMemberships, mode, user]);

  useEffect(() => {
    if (mode !== 'production' || !activeOrgId || !user?.emailVerified) return;
    loadOrganizationData(activeOrgId);
  }, [activeOrgId, loadOrganizationData, mode, user?.emailVerified]);

  const dataset = mode === 'demo' ? demoDataset : prodDataset;

  const currentRole: Role = useMemo(() => {
    if (mode === 'demo') return 'owner';
    if (!user || !dataset) return 'read_only';
    const match = dataset.members.find((m) => m.uid === user.uid);
    return match?.role || 'read_only';
  }, [dataset, mode, user]);

  const setMode = useCallback((nextMode: WorkspaceEnvironmentMode) => {
    setModeState(nextMode);
    setDataError(null);
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = createDemoDataset();
    setDemoDataset(fresh);
    sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh));
    notifyToast('Demo workspace restored to initial sample state.', 'info');
  }, [notifyToast]);

  const reloadWorkspace = useCallback(async () => {
    if (mode === 'production' && activeOrgId) {
      await loadOrganizationData(activeOrgId);
    }
  }, [activeOrgId, loadOrganizationData, mode]);

  // ---------------------------------------------------------------------------
  // Authentication
  // ---------------------------------------------------------------------------
  const loginWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleAuthProvider);
    setModeState('production');
    notifyToast('Signed in with Google.', 'success');
  }, [notifyToast]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
    setModeState('production');
    notifyToast('Signed in successfully.', 'success');
  }, [notifyToast]);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    await sendEmailVerification(cred.user);
    setModeState('production');
    notifyToast('Account created. Verification email sent.', 'success');
  }, [notifyToast]);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
    notifyToast('Verification email dispatched.', 'info');
  }, [notifyToast]);

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
    notifyToast('Password reset instructions sent if the account exists.', 'info');
  }, [notifyToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProdDataset(null);
    setMemberships([]);
    setActiveOrgId(null);
    notifyToast('Signed out.', 'info');
  }, [notifyToast]);

  // ---------------------------------------------------------------------------
  // Helper: Permission Guard & Activity Logging
  // ---------------------------------------------------------------------------
  const assertCanWriteMarketing = useCallback(() => {
    if (!ROLE_PERMISSIONS.canWriteMarketing(currentRole)) {
      throw new Error(`Role "${currentRole}" does not have marketing write permissions.`);
    }
  }, [currentRole]);

  const assertCanManageOrg = useCallback(() => {
    if (!ROLE_PERMISSIONS.canManageOrg(currentRole)) {
      throw new Error(`Role "${currentRole}" does not have administrator permissions.`);
    }
  }, [currentRole]);

  const recordAudit = useCallback(
    async (action: string, targetType: string, summary: string, targetId?: string) => {
      const nowIso = new Date().toISOString();
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          activityLogs: [
            {
              id: makeId('log'),
              orgId: prev.organization.id,
              actorUid: 'demo-owner',
              actorEmail: 'grace.wanjiku@savannacloud.example',
              action,
              targetType,
              targetId,
              summary,
              createdAt: nowIso,
            },
            ...prev.activityLogs,
          ].slice(0, 80),
        }));
        return;
      }

      if (!activeOrgId || !user) return;
      const logId = makeId('log');
      const path = `organizations/${activeOrgId}/activityLogs/${logId}`;
      try {
        await setDoc(doc(db, path), {
          orgId: activeOrgId,
          actorUid: user.uid,
          actorEmail: user.email || '',
          action,
          targetType,
          ...(targetId ? { targetId } : {}),
          summary: summary.slice(0, 295),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeOrgId, mode, user]
  );

  // ---------------------------------------------------------------------------
  // Organizations & Team
  // ---------------------------------------------------------------------------
  const createOrganization = useCallback(
    async (name: string) => {
      if (!user || !user.emailVerified) {
        throw new Error('Verified account required to create an organization.');
      }
      const orgId = makeId('org');
      const slug = `${toSlug(name)}-${Math.random().toString(36).slice(2, 6)}`;
      const displayName = user.displayName || user.email?.split('@')[0] || 'Owner';

      const batch = writeBatch(db);
      batch.set(doc(db, 'organizations', orgId), {
        name: name.trim(),
        slug,
        ownerId: user.uid,
        planTier: 'free',
        senderName: name.trim(),
        senderEmail: user.email || BRAND.defaultFromEmail,
        sendingDomain: '',
        domainVerified: false,
        dataRetentionDays: 365,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `organizations/${orgId}/members`, user.uid), {
        uid: user.uid,
        email: user.email || '',
        displayName,
        role: 'owner',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `users/${user.uid}/memberships`, orgId), {
        orgId,
        orgName: name.trim(),
        orgSlug: slug,
        role: 'owner',
        planTier: 'free',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', user.uid), {
        activeOrgId: orgId,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        await loadProductionMemberships(user);
        setActiveOrgId(orgId);
        notifyToast(`Created workspace "${name.trim()}".`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}`);
      }
    },
    [loadProductionMemberships, notifyToast, user]
  );

  const switchOrganization = useCallback(
    async (orgId: string) => {
      setActiveOrgId(orgId);
      if (mode === 'production' && user) {
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            activeOrgId: orgId,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        }
      }
    },
    [mode, user]
  );

  const acceptInvitation = useCallback(
    async (orgId: string, invitationId: string) => {
      if (!user || !user.emailVerified) {
        throw new Error('Verified email required to accept invitations.');
      }
      const invPath = `organizations/${orgId}/invitations/${invitationId}`;
      const invSnap = await getDoc(doc(db, invPath));
      if (!invSnap.exists()) {
        throw new Error('Invitation not found.');
      }
      const inv = mapDoc<Invitation>(invSnap.id, invSnap.data());
      if (inv.status !== 'pending') {
        throw new Error('Invitation is no longer active.');
      }
      if (inv.email.toLowerCase() !== (user.email || '').toLowerCase()) {
        throw new Error('This invitation belongs to a different email address.');
      }

      const batch = writeBatch(db);
      batch.set(doc(db, `organizations/${orgId}/members`, user.uid), {
        uid: user.uid,
        email: user.email || inv.email,
        displayName: user.displayName || inv.email.split('@')[0],
        role: inv.role,
        invitationId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, invPath), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `users/${user.uid}/memberships`, orgId), {
        orgId,
        orgName: orgId,
        orgSlug: orgId,
        role: inv.role,
        planTier: 'free',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        await loadProductionMemberships(user);
        setActiveOrgId(orgId);
        notifyToast('Joined organization workspace.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, invPath);
      }
    },
    [loadProductionMemberships, notifyToast, user]
  );

  const updateOrganizationSettings = useCallback(
    async (patch: Partial<Organization>) => {
      assertCanManageOrg();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          organization: { ...prev.organization, ...patch },
        }));
        notifyToast('Workspace settings updated (Demo).', 'success');
        return;
      }

      const orgPath = `organizations/${dataset.organization.id}`;
      try {
        await updateDoc(doc(db, orgPath), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        await recordAudit('org.settings.update', 'organization', 'Updated organization settings', dataset.organization.id);
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Workspace settings saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, orgPath);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  const inviteTeamMember = useCallback(
    async (email: string, role: Exclude<Role, 'owner'>) => {
      assertCanManageOrg();
      if (!dataset) return;
      const invId = makeId('inv');
      const expiresIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const nowIso = new Date().toISOString();

      if (mode === 'demo') {
        const inv: Invitation = {
          id: invId,
          orgId: dataset.organization.id,
          email: email.trim().toLowerCase(),
          role,
          status: 'pending',
          invitedBy: 'demo-owner',
          expiresAt: expiresIso,
          createdAt: nowIso,
        };
        setDemoDataset((prev) => ({
          ...prev,
          invitations: [inv, ...prev.invitations],
        }));
        await recordAudit('team.invite', 'invitation', `Invited ${email} as ${role}`, invId);
        notifyToast(`Invitation created for ${email}.`, 'success');
        return;
      }

      const path = `organizations/${dataset.organization.id}/invitations/${invId}`;
      try {
        await setDoc(doc(db, path), {
          orgId: dataset.organization.id,
          email: email.trim().toLowerCase(),
          role,
          status: 'pending',
          invitedBy: user?.uid || '',
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await recordAudit('team.invite', 'invitation', `Invited ${email} as ${role}`, invId);
        await loadOrganizationData(dataset.organization.id);
        notifyToast(`Invitation created for ${email}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast, recordAudit, user?.uid]
  );

  const updateMemberRole = useCallback(
    async (memberUid: string, role: Exclude<Role, 'owner'>) => {
      assertCanManageOrg();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          members: prev.members.map((m) => (m.uid === memberUid ? { ...m, role } : m)),
        }));
        notifyToast('Member role updated.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/members/${memberUid}`;
      try {
        await updateDoc(doc(db, path), { role, updatedAt: serverTimestamp() });
        await recordAudit('team.role.update', 'member', `Changed role to ${role}`, memberUid);
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Member role updated.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  const removeMember = useCallback(
    async (memberUid: string) => {
      assertCanManageOrg();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.uid !== memberUid || m.role === 'owner'),
        }));
        notifyToast('Member removed.', 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/members/${memberUid}`;
      try {
        await deleteDoc(doc(db, path));
        await recordAudit('team.member.remove', 'member', `Removed member ${memberUid}`, memberUid);
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Member removed.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  // ---------------------------------------------------------------------------
  // CRM: Contacts, Companies, Properties
  // ---------------------------------------------------------------------------
  const saveContact = useCallback(
    async (
      input: Omit<Contact, 'id' | 'orgId' | 'leadScore' | 'qualificationStatus'> & { id?: string }
    ): Promise<Contact> => {
      assertCanWriteMarketing();
      if (!dataset) throw new Error('No active workspace.');
      const nowIso = new Date().toISOString();
      const contactId = input.id || makeId('cnt');
      const existing = dataset.contacts.find((c) => c.id === contactId);

      const draft: Contact = {
        ...input,
        id: contactId,
        orgId: dataset.organization.id,
        leadScore: existing?.leadScore ?? 0,
        qualificationStatus: existing?.qualificationStatus ?? 'cold',
        lastActivityAt: nowIso,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const scoreEval = evaluateLeadScore(
        draft,
        dataset.leadScoringRules,
        dataset.emailEvents,
        dataset.formSubmissions
      );
      draft.leadScore = scoreEval.newScore;
      draft.qualificationStatus = scoreEval.qualificationStatus;

      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          contacts: existing
            ? prev.contacts.map((c) => (c.id === contactId ? draft : c))
            : [draft, ...prev.contacts],
        }));
        notifyToast(existing ? 'Contact updated.' : 'Contact created.', 'success');
        return draft;
      }

      const path = `organizations/${dataset.organization.id}/contacts/${contactId}`;
      try {
        const { id: _id, createdAt: _c, updatedAt: _u, ...cleanFields } = draft;
        if (existing) {
          await updateDoc(doc(db, path), {
            ...cleanFields,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, path), {
            ...cleanFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await recordAudit(
          existing ? 'contact.update' : 'contact.create',
          'contact',
          `${existing ? 'Updated' : 'Created'} contact ${draft.email}`,
          contactId
        );
        await loadOrganizationData(dataset.organization.id);
        notifyToast(existing ? 'Contact updated.' : 'Contact created.', 'success');
        return draft;
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  const deleteContact = useCallback(
    async (contactId: string) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          contacts: prev.contacts.filter((c) => c.id !== contactId),
        }));
        notifyToast('Contact deleted.', 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/contacts/${contactId}`;
      try {
        await deleteDoc(doc(db, path));
        await recordAudit('contact.delete', 'contact', `Deleted contact ${contactId}`, contactId);
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Contact deleted.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  const importContactsBulk = useCallback(
    async (rows: Array<Partial<Contact>>): Promise<number> => {
      assertCanWriteMarketing();
      if (!dataset) return 0;
      const nowIso = new Date().toISOString();
      const validRows = rows.filter((r) => r.email && r.email.includes('@')).slice(0, 200);
      if (validRows.length === 0) return 0;

      const built: Contact[] = validRows.map((r) => ({
        id: makeId('cnt'),
        orgId: dataset.organization.id,
        firstName: (r.firstName || 'Contact').slice(0, 100),
        lastName: (r.lastName || '').slice(0, 100),
        email: String(r.email).trim().toLowerCase(),
        phone: r.phone || '',
        companyName: r.companyName || '',
        jobTitle: r.jobTitle || '',
        country: r.country || '',
        city: r.city || '',
        lifecycleStage: r.lifecycleStage || 'lead',
        leadStatus: r.leadStatus || 'new',
        source: 'CSV Import',
        tags: r.tags || ['csv-import'],
        customProperties: {},
        consentStatus: r.consentStatus || 'subscribed',
        consentSource: 'CSV Import',
        leadScore: 0,
        qualificationStatus: 'cold',
        lastActivityAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          contacts: [...built, ...prev.contacts],
        }));
        notifyToast(`Imported ${built.length} contacts.`, 'success');
        return built.length;
      }

      const batch = writeBatch(db);
      for (const c of built) {
        const { id, createdAt: _c, updatedAt: _u, ...rest } = c;
        batch.set(doc(db, `organizations/${dataset.organization.id}/contacts`, id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        await recordAudit('contact.import', 'contact', `Imported ${built.length} contacts via CSV`);
        await loadOrganizationData(dataset.organization.id);
        notifyToast(`Imported ${built.length} contacts.`, 'success');
        return built.length;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `organizations/${dataset.organization.id}/contacts`);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  const saveCompany = useCallback(
    async (input: Omit<Company, 'id' | 'orgId'> & { id?: string }) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const id = input.id || makeId('comp');
      const existing = dataset.companies.find((c) => c.id === id);
      const company: Company = {
        ...input,
        id,
        orgId: dataset.organization.id,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          companies: existing
            ? prev.companies.map((c) => (c.id === id ? company : c))
            : [company, ...prev.companies],
        }));
        notifyToast(existing ? 'Company updated.' : 'Company created.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/companies/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = company;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast(existing ? 'Company updated.' : 'Company created.', 'success');
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  const savePropertyDefinition = useCallback(
    async (input: Omit<PropertyDefinition, 'id' | 'orgId'>) => {
      assertCanManageOrg();
      if (!dataset) return;
      const id = makeId('prop');
      const def: PropertyDefinition = { ...input, id, orgId: dataset.organization.id };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          propertyDefinitions: [...prev.propertyDefinitions, def],
        }));
        notifyToast(`Added custom property "${input.label}".`, 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/propertyDefinitions/${id}`;
      try {
        await setDoc(doc(db, path), {
          orgId: dataset.organization.id,
          key: input.key,
          label: input.label,
          fieldType: input.fieldType,
          options: input.options || [],
          required: input.required,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await loadOrganizationData(dataset.organization.id);
        notifyToast(`Added custom property "${input.label}".`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast]
  );

  // ---------------------------------------------------------------------------
  // Segmentation
  // ---------------------------------------------------------------------------
  const saveSegment = useCallback(
    async (input: Omit<Segment, 'id' | 'orgId' | 'contactCount' | 'createdBy'> & { id?: string }) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const id = input.id || makeId('seg');
      const existing = dataset.segments.find((s) => s.id === id);
      const draft: Segment = {
        ...input,
        id,
        orgId: dataset.organization.id,
        contactCount: 0,
        createdBy: user?.uid || 'demo-owner',
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      draft.contactCount = evaluateSegmentMembers(draft, dataset.contacts, {
        emailEvents: dataset.emailEvents,
        formSubmissions: dataset.formSubmissions,
      }).length;

      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          segments: existing
            ? prev.segments.map((s) => (s.id === id ? draft : s))
            : [draft, ...prev.segments],
        }));
        notifyToast(existing ? 'Segment updated.' : 'Segment created.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/segments/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = draft;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast(existing ? 'Segment updated.' : 'Segment created.', 'success');
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, user?.uid]
  );

  const deleteSegment = useCallback(
    async (segmentId: string) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          segments: prev.segments.filter((s) => s.id !== segmentId),
        }));
        notifyToast('Segment deleted.', 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/segments/${segmentId}`;
      try {
        await deleteDoc(doc(db, path));
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Segment deleted.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  // ---------------------------------------------------------------------------
  // Campaigns, Templates, Suppression & Dispatch
  // ---------------------------------------------------------------------------
  const saveCampaign = useCallback(
    async (
      input: Omit<Campaign, 'id' | 'orgId' | 'createdBy' | 'stats'> & { id?: string; stats?: Campaign['stats'] }
    ): Promise<Campaign> => {
      assertCanWriteMarketing();
      if (!dataset) throw new Error('No active workspace.');
      const id = input.id || makeId('camp');
      const existing = dataset.campaigns.find((c) => c.id === id);
      const campaign: Campaign = {
        ...input,
        id,
        orgId: dataset.organization.id,
        createdBy: existing?.createdBy || user?.uid || 'demo-owner',
        stats: input.stats ||
          existing?.stats || {
            recipients: 0,
            accepted: 0,
            delivered: 0,
            opened: 0,
            uniqueOpens: 0,
            clicked: 0,
            uniqueClicks: 0,
            bounced: 0,
            unsubscribed: 0,
            complained: 0,
            conversions: 0,
            simulatedCount: 0,
          },
        createdAt: existing?.createdAt || new Date().toISOString(),
      };

      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          campaigns: existing
            ? prev.campaigns.map((c) => (c.id === id ? campaign : c))
            : [campaign, ...prev.campaigns],
        }));
        notifyToast(existing ? 'Campaign saved.' : 'Campaign created.', 'success');
        return campaign;
      }

      const path = `organizations/${dataset.organization.id}/campaigns/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = campaign;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast(existing ? 'Campaign saved.' : 'Campaign created.', 'success');
        return campaign;
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, user?.uid]
  );

  const duplicateCampaign = useCallback(
    async (campaignId: string) => {
      assertCanWriteMarketing();
      const orig = dataset?.campaigns.find((c) => c.id === campaignId);
      if (!orig) return;
      await saveCampaign({
        name: `${orig.name} (Copy)`,
        subject: orig.subject,
        previewText: orig.previewText,
        senderName: orig.senderName,
        senderEmail: orig.senderEmail,
        replyTo: orig.replyTo,
        segmentId: orig.segmentId,
        segmentName: orig.segmentName,
        blocks: orig.blocks,
        status: 'draft',
        deliveryMode: providers.emailProvider === 'simulation' ? 'simulated' : 'live',
      });
    },
    [assertCanWriteMarketing, dataset?.campaigns, providers.emailProvider, saveCampaign]
  );

  const deleteCampaign = useCallback(
    async (campaignId: string) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          campaigns: prev.campaigns.filter((c) => c.id !== campaignId),
        }));
        notifyToast('Campaign deleted.', 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/campaigns/${campaignId}`;
      try {
        await deleteDoc(doc(db, path));
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Campaign deleted.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  const dispatchCampaign = useCallback(
    async (campaignId: string, options?: { forceSimulation?: boolean }) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const campaign = dataset.campaigns.find((c) => c.id === campaignId);
      if (!campaign) throw new Error('Campaign not found.');

      const segment = dataset.segments.find((s) => s.id === campaign.segmentId);
      const rawRecipients = segment
        ? evaluateSegmentMembers(segment, dataset.contacts, {
            emailEvents: dataset.emailEvents,
            formSubmissions: dataset.formSubmissions,
          })
        : dataset.contacts;

      const suppressedEmails = new Set(
        dataset.suppressionList.map((s) => s.email.toLowerCase())
      );
      const eligible = rawRecipients.filter(
        (c) => c.consentStatus === 'subscribed' && !suppressedEmails.has(c.email.toLowerCase())
      );

      if (eligible.length === 0) {
        notifyToast('No eligible subscribed recipients found for this audience.', 'error');
        return;
      }

      const nowIso = new Date().toISOString();

      if (mode === 'demo') {
        // Explicit simulation in Demo Mode (never reports real email delivery)
        const simEvents: EmailEvent[] = eligible.map((c) => ({
          id: makeId('ev'),
          orgId: dataset.organization.id,
          campaignId: campaign.id,
          contactId: c.id,
          contactEmail: c.email,
          eventType: 'simulated',
          deliveryMode: 'simulated',
          reason: 'Demo Environment Simulation (no external email dispatched)',
          createdAt: nowIso,
        }));

        const updated: Campaign = {
          ...campaign,
          status: 'sent',
          deliveryMode: 'simulated',
          sentAt: nowIso,
          stats: {
            ...campaign.stats,
            recipients: eligible.length,
            simulatedCount: eligible.length,
          },
        };

        setDemoDataset((prev) => ({
          ...prev,
          campaigns: prev.campaigns.map((c) => (c.id === campaign.id ? updated : c)),
          emailEvents: [...simEvents, ...prev.emailEvents],
          notifications: [
            {
              id: makeId('notif'),
              orgId: prev.organization.id,
              title: 'Demo campaign simulated',
              message: `"${campaign.name}" simulated ${eligible.length} sends in Demo Sandbox.`,
              category: 'campaign',
              linkView: 'campaigns',
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
        }));
        notifyToast(`Simulated dispatch for ${eligible.length} recipients (Demo Mode).`, 'info');
        return;
      }

      // Production Mode: call server /api/email/send with verified Firebase ID Token
      if (!auth.currentUser) throw new Error('Authentication required.');
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/email/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          campaignId: campaign.id,
          subject: campaign.subject,
          previewText: campaign.previewText || '',
          senderName: campaign.senderName,
          senderEmail: campaign.senderEmail,
          replyTo: campaign.replyTo || campaign.senderEmail,
          blocks: campaign.blocks,
          recipients: eligible.map((c) => ({
            id: c.id,
            email: c.email,
            firstName: c.firstName,
            lastName: c.lastName,
            companyName: c.companyName || '',
            customProperties: c.customProperties || {},
          })),
          suppressedEmails: dataset.suppressionList.map((s) => s.email),
          forceSimulation: options?.forceSimulation ?? false,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({ error: 'Dispatch failed' }));
        throw new Error(errBody.error || 'Failed to dispatch campaign');
      }

      const data = (await response.json()) as {
        provider: string;
        deliveryMode: 'live' | 'simulated';
        results: Array<{
          contactId: string;
          email: string;
          status: 'accepted' | 'failed' | 'suppressed' | 'simulated';
          deliveryMode: 'live' | 'simulated';
          providerMessageId?: string;
          reason: string;
        }>;
      };

      const batch = writeBatch(db);
      let acceptedCount = 0;
      let simulatedCount = 0;
      for (const r of data.results) {
        const evId = makeId('ev');
        const evType =
          r.status === 'simulated'
            ? 'simulated'
            : r.status === 'accepted'
            ? 'accepted'
            : 'failed';
        if (evType === 'accepted') acceptedCount += 1;
        if (evType === 'simulated') simulatedCount += 1;

        batch.set(doc(db, `organizations/${dataset.organization.id}/emailEvents`, evId), {
          orgId: dataset.organization.id,
          campaignId: campaign.id,
          contactId: r.contactId,
          contactEmail: r.email,
          eventType: evType,
          deliveryMode: r.deliveryMode,
          ...(r.providerMessageId ? { providerMessageId: r.providerMessageId } : {}),
          reason: r.reason.slice(0, 290),
          createdAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, `organizations/${dataset.organization.id}/campaigns`, campaign.id), {
        status: 'sent',
        deliveryMode: data.deliveryMode,
        sentAt: nowIso,
        stats: {
          ...campaign.stats,
          recipients: data.results.length,
          accepted: acceptedCount,
          simulatedCount,
        },
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      await recordAudit(
        'campaign.dispatch',
        'campaign',
        `Dispatched "${campaign.name}" via ${data.provider} (${data.deliveryMode}) to ${data.results.length} recipients`,
        campaign.id
      );
      await loadOrganizationData(dataset.organization.id);
      notifyToast(
        data.deliveryMode === 'live'
          ? `Accepted by ${data.provider} for ${acceptedCount} recipients.`
          : `Simulated ${simulatedCount} sends (configure RESEND_API_KEY or SENDGRID_API_KEY for live delivery).`,
        data.deliveryMode === 'live' ? 'success' : 'info'
      );
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, recordAudit]
  );

  const saveEmailTemplate = useCallback(
    async (input: Omit<EmailTemplate, 'id' | 'orgId' | 'createdBy'> & { id?: string }) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const id = input.id || makeId('tpl');
      const existing = dataset.emailTemplates.find((t) => t.id === id);
      const tpl: EmailTemplate = {
        ...input,
        id,
        orgId: dataset.organization.id,
        createdBy: existing?.createdBy || user?.uid || 'demo-owner',
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          emailTemplates: existing
            ? prev.emailTemplates.map((t) => (t.id === id ? tpl : t))
            : [tpl, ...prev.emailTemplates],
        }));
        notifyToast('Template saved.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/emailTemplates/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = tpl;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Template saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, user?.uid]
  );

  const addSuppression = useCallback(
    async (email: string, reason: SuppressionRecord['reason'], source: string) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const cleanEmail = email.trim().toLowerCase();
      const id = makeId('sup');
      const nowIso = new Date().toISOString();
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          suppressionList: [
            { id, orgId: prev.organization.id, email: cleanEmail, reason, source, createdAt: nowIso },
            ...prev.suppressionList,
          ],
          contacts: prev.contacts.map((c) =>
            c.email.toLowerCase() === cleanEmail ? { ...c, consentStatus: 'unsubscribed' } : c
          ),
        }));
        notifyToast(`${cleanEmail} added to suppression list.`, 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/suppressionList/${id}`;
      try {
        await setDoc(doc(db, path), {
          orgId: dataset.organization.id,
          email: cleanEmail,
          reason,
          source,
          createdAt: serverTimestamp(),
        });
        await loadOrganizationData(dataset.organization.id);
        notifyToast(`${cleanEmail} added to suppression list.`, 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  // ---------------------------------------------------------------------------
  // Workflows & Persistent Execution Engine
  // ---------------------------------------------------------------------------
  const saveWorkflow = useCallback(
    async (input: Omit<Workflow, 'id' | 'orgId' | 'createdBy' | 'stats'> & { id?: string; stats?: Workflow['stats'] }): Promise<Workflow> => {
      assertCanWriteMarketing();
      if (!dataset) throw new Error('No active workspace.');
      const id = input.id || makeId('wf');
      const existing = dataset.workflows.find((w) => w.id === id);
      const wf: Workflow = {
        ...input,
        id,
        orgId: dataset.organization.id,
        stats: input.stats || existing?.stats || { enrolled: 0, completed: 0, failed: 0 },
        createdBy: existing?.createdBy || user?.uid || 'demo-owner',
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          workflows: existing
            ? prev.workflows.map((w) => (w.id === id ? wf : w))
            : [wf, ...prev.workflows],
        }));
        notifyToast('Workflow saved.', 'success');
        return wf;
      }
      const path = `organizations/${dataset.organization.id}/workflows/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = wf;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Workflow saved.', 'success');
        return wf;
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, user?.uid]
  );

  const enrollContactInWorkflow = useCallback(
    async (workflowId: string, contactId: string) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const wf = dataset.workflows.find((w) => w.id === workflowId);
      const contact = dataset.contacts.find((c) => c.id === contactId);
      if (!wf || !contact) throw new Error('Workflow or contact not found.');
      const { job } = createEnrollmentJob(wf, contact);
      if (!job) throw new Error('Workflow has no trigger node.');

      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          automationJobs: [job, ...prev.automationJobs],
          workflows: prev.workflows.map((w) =>
            w.id === wf.id
              ? { ...w, stats: { ...w.stats, enrolled: w.stats.enrolled + 1 } }
              : w
          ),
        }));
        notifyToast(`Enrolled ${contact.firstName} ${contact.lastName} into "${wf.name}".`, 'success');
        return;
      }

      const batch = writeBatch(db);
      const { id, createdAt: _c, updatedAt: _u, ...jobRest } = job;
      batch.set(doc(db, `organizations/${dataset.organization.id}/automationJobs`, id), {
        ...jobRest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, `organizations/${dataset.organization.id}/workflows`, wf.id), {
        stats: { ...wf.stats, enrolled: wf.stats.enrolled + 1 },
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await loadOrganizationData(dataset.organization.id);
      notifyToast(`Enrolled ${contact.firstName} ${contact.lastName}.`, 'success');
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  const runWorkflowWorker = useCallback(
    async (options?: { ignoreDelays?: boolean }): Promise<number> => {
      assertCanWriteMarketing();
      if (!dataset) return 0;

      const pendingPatches = new Map<string, Partial<Contact>>();
      const createdNotifications: NotificationItem[] = [];
      const createdSimEvents: EmailEvent[] = [];
      const nowIso = new Date().toISOString();

      const result = await processDueWorkflowJobs(
        dataset.workflows,
        dataset.automationJobs,
        {
          contacts: dataset.contacts,
          segments: dataset.segments,
          emailEvents: dataset.emailEvents,
          formSubmissions: dataset.formSubmissions,
          onUpdateContact: async (contactId, patch) => {
            const cur = pendingPatches.get(contactId) || {};
            pendingPatches.set(contactId, { ...cur, ...patch });
          },
          onSendWorkflowEmail: async (contact, subject, _body) => {
            createdSimEvents.push({
              id: makeId('ev'),
              orgId: dataset.organization.id,
              campaignId: 'workflow-email',
              contactId: contact.id,
              contactEmail: contact.email,
              eventType: 'simulated',
              deliveryMode: 'simulated',
              reason: `Workflow email: ${subject}`,
              createdAt: nowIso,
            });
            return {
              deliveryMode: 'simulated',
              detail: `Prepared email "${subject}" for ${contact.email}`,
            };
          },
          onCreateNotification: async (title, message, category) => {
            createdNotifications.push({
              id: makeId('notif'),
              orgId: dataset.organization.id,
              title,
              message,
              category,
              linkView: 'workflows',
              read: false,
              createdAt: nowIso,
            });
          },
        },
        options
      );

      if (result.processedJobs.length === 0) {
        notifyToast('No due workflow jobs in queue.', 'info');
        return 0;
      }

      if (mode === 'demo') {
        const processedMap = new Map(result.processedJobs.map((j) => [j.id, j]));
        setDemoDataset((prev) => ({
          ...prev,
          contacts: prev.contacts.map((c) =>
            pendingPatches.has(c.id) ? { ...c, ...pendingPatches.get(c.id)! } : c
          ),
          automationJobs: [
            ...result.newJobs,
            ...prev.automationJobs.map((j) => processedMap.get(j.id) || j),
          ],
          workflowExecutions: [...result.executions, ...prev.workflowExecutions],
          notifications: [...createdNotifications, ...prev.notifications],
          emailEvents: [...createdSimEvents, ...prev.emailEvents],
        }));
        notifyToast(`Worker processed ${result.processedJobs.length} job(s), queued ${result.newJobs.length} next step(s).`, 'success');
        return result.processedJobs.length;
      }

      const batch = writeBatch(db);
      for (const pj of result.processedJobs) {
        batch.update(doc(db, `organizations/${dataset.organization.id}/automationJobs`, pj.id), {
          status: pj.status,
          attempts: pj.attempts,
          scheduledFor: pj.scheduledFor,
          ...(pj.lastError ? { lastError: pj.lastError } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      for (const nj of result.newJobs) {
        const { id, createdAt: _c, updatedAt: _u, ...rest } = nj;
        batch.set(doc(db, `organizations/${dataset.organization.id}/automationJobs`, id), {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const ex of result.executions) {
        const { id, createdAt: _c, ...rest } = ex;
        batch.set(doc(db, `organizations/${dataset.organization.id}/workflowExecutions`, id), {
          ...rest,
          createdAt: serverTimestamp(),
        });
      }
      for (const [cid, patch] of pendingPatches.entries()) {
        batch.update(doc(db, `organizations/${dataset.organization.id}/contacts`, cid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      }
      for (const n of createdNotifications) {
        const { id, createdAt: _c, ...rest } = n;
        batch.set(doc(db, `organizations/${dataset.organization.id}/notifications`, id), {
          ...rest,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await loadOrganizationData(dataset.organization.id);
      notifyToast(`Worker processed ${result.processedJobs.length} job(s).`, 'success');
      return result.processedJobs.length;
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  // ---------------------------------------------------------------------------
  // Lead Scoring
  // ---------------------------------------------------------------------------
  const saveLeadScoringRule = useCallback(
    async (input: Omit<LeadScoringRule, 'id' | 'orgId'> & { id?: string }) => {
      assertCanManageOrg();
      if (!dataset) return;
      const id = input.id || makeId('rule');
      const existing = dataset.leadScoringRules.find((r) => r.id === id);
      const rule: LeadScoringRule = { ...input, id, orgId: dataset.organization.id };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          leadScoringRules: existing
            ? prev.leadScoringRules.map((r) => (r.id === id ? rule : r))
            : [...prev.leadScoringRules, rule],
        }));
        notifyToast('Lead scoring rule saved.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/leadScoringRules/${id}`;
      try {
        const { id: _id, ...rest } = rule;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Lead scoring rule saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast]
  );

  const deleteLeadScoringRule = useCallback(
    async (ruleId: string) => {
      assertCanManageOrg();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          leadScoringRules: prev.leadScoringRules.filter((r) => r.id !== ruleId),
        }));
        notifyToast('Scoring rule removed.', 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/leadScoringRules/${ruleId}`;
      try {
        await deleteDoc(doc(db, path));
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Scoring rule removed.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [assertCanManageOrg, dataset, loadOrganizationData, mode, notifyToast]
  );

  const recomputeAllLeadScores = useCallback(async () => {
    assertCanWriteMarketing();
    if (!dataset) return;
    const nowIso = new Date().toISOString();
    const newHistory: LeadScoreHistory[] = [];
    const updatedContacts = dataset.contacts.map((contact) => {
      const evalRes = evaluateLeadScore(
        contact,
        dataset.leadScoringRules,
        dataset.emailEvents,
        dataset.formSubmissions
      );
      if (evalRes.newScore !== contact.leadScore) {
        for (const h of evalRes.historyEntries) {
          newHistory.push({ ...h, id: makeId('lsh'), createdAt: nowIso });
        }
      }
      return {
        ...contact,
        leadScore: evalRes.newScore,
        qualificationStatus: evalRes.qualificationStatus,
      };
    });

    if (mode === 'demo') {
      setDemoDataset((prev) => ({
        ...prev,
        contacts: updatedContacts,
        leadScoreHistory: [...newHistory, ...prev.leadScoreHistory].slice(0, 100),
      }));
      notifyToast(`Recomputed deterministic scores for ${updatedContacts.length} contacts.`, 'success');
      return;
    }

    const batch = writeBatch(db);
    for (const c of updatedContacts) {
      batch.update(doc(db, `organizations/${dataset.organization.id}/contacts`, c.id), {
        leadScore: c.leadScore,
        qualificationStatus: c.qualificationStatus,
        updatedAt: serverTimestamp(),
      });
    }
    for (const h of newHistory.slice(0, 30)) {
      const { id, createdAt: _c, ...rest } = h;
      batch.set(doc(db, `organizations/${dataset.organization.id}/leadScoreHistory`, id), {
        ...rest,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await loadOrganizationData(dataset.organization.id);
    notifyToast(`Recomputed scores for ${updatedContacts.length} contacts.`, 'success');
  }, [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]);

  // ---------------------------------------------------------------------------
  // Forms & Landing Pages
  // ---------------------------------------------------------------------------
  const saveForm = useCallback(
    async (input: Omit<MarketingForm, 'id' | 'orgId' | 'submissionCount'> & { id?: string }) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const id = input.id || makeId('form');
      const existing = dataset.forms.find((f) => f.id === id);
      const form: MarketingForm = {
        ...input,
        id,
        orgId: dataset.organization.id,
        submissionCount: existing?.submissionCount || 0,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          forms: existing ? prev.forms.map((f) => (f.id === id ? form : f)) : [form, ...prev.forms],
        }));
        notifyToast('Form saved.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/forms/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = form;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Form saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  const submitMarketingForm = useCallback(
    async (
      formId: string,
      payload: { email: string; consentGranted: boolean; fields: Record<string, string | boolean> }
    ) => {
      if (!dataset) return;
      const form = dataset.forms.find((f) => f.id === formId);
      if (!form) throw new Error('Form not found.');

      const res = await fetch(`/api/public/forms/${encodeURIComponent(form.slug)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formId,
          email: payload.email,
          consentGranted: payload.consentGranted,
          honeypot: '',
          fields: payload.fields,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Form validation failed' }));
        throw new Error(err.error || 'Submission rejected');
      }

      const nowIso = new Date().toISOString();
      const existingContact = dataset.contacts.find(
        (c) => c.email.toLowerCase() === payload.email.trim().toLowerCase()
      );
      const contactId = existingContact?.id || makeId('cnt');
      const submissionId = makeId('sub');

      const submission: FormSubmission = {
        id: submissionId,
        orgId: dataset.organization.id,
        formId: form.id,
        formName: form.name,
        contactId,
        email: payload.email.trim().toLowerCase(),
        data: payload.fields,
        consentGranted: payload.consentGranted,
        createdAt: nowIso,
      };

      const savedContact: Contact = existingContact
        ? {
            ...existingContact,
            consentStatus: payload.consentGranted ? 'subscribed' : existingContact.consentStatus,
            lastActivityAt: nowIso,
          }
        : {
            id: contactId,
            orgId: dataset.organization.id,
            firstName: String(payload.fields.firstName || 'New'),
            lastName: String(payload.fields.lastName || 'Lead'),
            email: payload.email.trim().toLowerCase(),
            phone: String(payload.fields.phone || ''),
            companyName: String(payload.fields.companyName || ''),
            lifecycleStage: 'lead',
            leadStatus: 'new',
            source: `Form: ${form.name}`,
            tags: ['form-lead'],
            customProperties: {},
            consentStatus: payload.consentGranted ? 'subscribed' : 'pending',
            consentSource: `Form: ${form.name}`,
            leadScore: 30,
            qualificationStatus: 'warm',
            lastActivityAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          contacts: existingContact
            ? prev.contacts.map((c) => (c.id === contactId ? savedContact : c))
            : [savedContact, ...prev.contacts],
          formSubmissions: [submission, ...prev.formSubmissions],
          forms: prev.forms.map((f) =>
            f.id === form.id ? { ...f, submissionCount: f.submissionCount + 1 } : f
          ),
        }));
        notifyToast(form.successMessage, 'success');
        return;
      }

      const batch = writeBatch(db);
      const { id: _cid, createdAt: _cc, updatedAt: _cu, ...contactRest } = savedContact;
      if (existingContact) {
        batch.update(doc(db, `organizations/${dataset.organization.id}/contacts`, contactId), {
          consentStatus: savedContact.consentStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, `organizations/${dataset.organization.id}/contacts`, contactId), {
          ...contactRest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const { id: _sid, createdAt: _sc, ...subRest } = submission;
      batch.set(doc(db, `organizations/${dataset.organization.id}/formSubmissions`, submissionId), {
        ...subRest,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, `organizations/${dataset.organization.id}/forms`, form.id), {
        submissionCount: form.submissionCount + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await loadOrganizationData(dataset.organization.id);
      notifyToast(form.successMessage, 'success');
    },
    [dataset, loadOrganizationData, mode, notifyToast]
  );

  const saveLandingPage = useCallback(
    async (input: Omit<LandingPage, 'id' | 'orgId' | 'views'> & { id?: string }) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const id = input.id || makeId('lp');
      const existing = dataset.landingPages.find((l) => l.id === id);
      const page: LandingPage = {
        ...input,
        id,
        orgId: dataset.organization.id,
        views: existing?.views || 0,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          landingPages: existing
            ? prev.landingPages.map((p) => (p.id === id ? page : p))
            : [page, ...prev.landingPages],
        }));
        notifyToast('Landing page saved.', 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/landingPages/${id}`;
      try {
        const { id: _id, createdAt: _c, ...rest } = page;
        if (existing) {
          await updateDoc(doc(db, path), { ...rest, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path), { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Landing page saved.', 'success');
      } catch (err) {
        handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  // ---------------------------------------------------------------------------
  // Media & Notifications
  // ---------------------------------------------------------------------------
  const addMediaAsset = useCallback(
    async (input: Omit<MediaAsset, 'id' | 'orgId' | 'uploadedBy' | 'createdAt'>) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      const id = makeId('asset');
      const nowIso = new Date().toISOString();
      const asset: MediaAsset = {
        ...input,
        id,
        orgId: dataset.organization.id,
        uploadedBy: user?.uid || 'demo-owner',
        createdAt: nowIso,
      };
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          assets: [asset, ...prev.assets],
        }));
        notifyToast(`Added asset "${asset.name}".`, 'success');
        return;
      }
      const path = `organizations/${dataset.organization.id}/assets/${id}`;
      try {
        await setDoc(doc(db, path), {
          orgId: dataset.organization.id,
          name: asset.name,
          fileType: asset.fileType,
          sizeBytes: asset.sizeBytes,
          url: asset.url,
          altText: asset.altText || '',
          uploadedBy: asset.uploadedBy,
          createdAt: serverTimestamp(),
        });
        await loadOrganizationData(dataset.organization.id);
        notifyToast(`Added asset "${asset.name}".`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast, user?.uid]
  );

  const deleteMediaAsset = useCallback(
    async (assetId: string) => {
      assertCanWriteMarketing();
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          assets: prev.assets.filter((a) => a.id !== assetId),
        }));
        notifyToast('Asset removed.', 'info');
        return;
      }
      const path = `organizations/${dataset.organization.id}/assets/${assetId}`;
      try {
        await deleteDoc(doc(db, path));
        await loadOrganizationData(dataset.organization.id);
        notifyToast('Asset removed.', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [assertCanWriteMarketing, dataset, loadOrganizationData, mode, notifyToast]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      if (!dataset) return;
      if (mode === 'demo') {
        setDemoDataset((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) =>
            n.id === notificationId ? { ...n, read: true } : n
          ),
        }));
        return;
      }
      const path = `organizations/${dataset.organization.id}/notifications/${notificationId}`;
      try {
        await updateDoc(doc(db, path), { read: true });
        setProdDataset((prev) =>
          prev
            ? {
                ...prev,
                notifications: prev.notifications.map((n) =>
                  n.id === notificationId ? { ...n, read: true } : n
                ),
              }
            : null
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [dataset, mode]
  );

  const value: WorkspaceContextValue = {
    mode,
    setMode,
    authReady,
    user,
    memberships,
    activeOrgId,
    currentRole,
    dataset,
    loadingData,
    dataError,
    providers,
    toasts,
    notifyToast,
    dismissToast,
    resetDemoData,
    reloadWorkspace,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    requestPasswordReset,
    logout,
    createOrganization,
    switchOrganization,
    acceptInvitation,
    updateOrganizationSettings,
    inviteTeamMember,
    updateMemberRole,
    removeMember,
    saveContact,
    deleteContact,
    importContactsBulk,
    saveCompany,
    savePropertyDefinition,
    saveSegment,
    deleteSegment,
    saveCampaign,
    duplicateCampaign,
    deleteCampaign,
    dispatchCampaign,
    saveEmailTemplate,
    addSuppression,
    saveWorkflow,
    enrollContactInWorkflow,
    runWorkflowWorker,
    saveLeadScoringRule,
    deleteLeadScoringRule,
    recomputeAllLeadScores,
    saveForm,
    submitMarketingForm,
    saveLandingPage,
    addMediaAsset,
    deleteMediaAsset,
    markNotificationRead,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
