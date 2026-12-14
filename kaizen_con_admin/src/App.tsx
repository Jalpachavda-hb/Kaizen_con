import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router";
import SignIn from "./pages/AuthPages/SignIn";
import NotFound from "./pages/OtherPage/NotFound";
import UserProfiles from "./pages/UserProfiles";
import AppLayout from "./layout/AppLayout";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import PublicRoute from "./components/auth/PublicRoute";
import { ScrollToTop } from "./components/common/ScrollToTop";
import { ToastProvider } from "./context/ToastContext";
import { InstantTooltipProvider } from "./components/common/InstantTooltip";

// Kaizen Con Conference & System Pages
import Home from "./pages/Dashboard/Home";
import SpeakersPage from "./pages/Conference/SpeakersPage";
import SchedulesPage from "./pages/Conference/SchedulesPage";
import SessionsPage from "./pages/Conference/SessionsPage";
import SessionFeedbackPage from "./pages/Conference/SessionFeedbackPage";
import TopicsPage from "./pages/Conference/TopicsPage";
import ExhibitorsPage from "./pages/Conference/ExhibitorsPage";
import TopDelegatesPage from "./pages/Conference/TopDelegatesPage";
import DelegatesPage from "./pages/Conference/DelegatesPage";
import DelegateBansPage from "./pages/Conference/DelegateBansPage";
import DelegateSyncDifferencesPage from "./pages/Conference/DelegateSyncDifferencesPage";
import UsersPage from "./pages/System/UsersPage";
import GroupsPage from "./pages/System/GroupsPage";
import SendToEmailPage from "./pages/AgentSettings/SendToEmailPage";
import CampaignsPage from "./pages/AgentSettings/CampaignsPage";
import CreateCampaignPage from "./pages/AgentSettings/CreateCampaignPage";
import CampaignLogsPage from "./pages/AgentSettings/CampaignLogsPage";
import TemplatesPage from "./pages/AgentSettings/TemplatesPage";
import PollsPage from "./pages/Conference/PollsPage";
import QAPage from "./pages/Conference/QAPage";
import KaiPage from "./pages/Conference/KaiPage";
import KaiQuestionsPage from "./pages/Conference/KaiQuestionsPage";
import EvidenceMatrixPage from "./pages/Conference/EvidenceMatrixPage";
import LiveTranscriptPage from "./pages/Conference/LiveTranscriptPage";
import PrivacyPolicyPage from "./pages/Legal/PrivacyPolicyPage";
import StandalonePrivacyPolicy from "./pages/Legal/StandalonePrivacyPolicy";
import WebsiteSettingsPage from "./pages/WebsiteSettings/WebsiteSettingsPage";
import NotificationsPage from "./pages/WebsiteSettings/NotificationsPage";
import ModerationPage from "./pages/Moderation/ModerationPage";

export default function App() {
  return (
    <ToastProvider>
      <InstantTooltipProvider>
        <Router  basename="/admin">
          <ScrollToTop />
          <Routes>
          {/* Protected Dashboard & Conference Routes */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              {/* Overview */}
              <Route index path="/" element={<Home />} />
              <Route path="/dashboard" element={<Home />} />

              {/* Conference */}
              <Route path="/faculty" element={<SpeakersPage />} />
              <Route path="/conference/faculty" element={<SpeakersPage />} />
              <Route path="/speakers" element={<SpeakersPage />} />
              <Route path="/conference/speakers" element={<SpeakersPage />} />

              <Route path="/schedules" element={<SchedulesPage />} />
              <Route path="/conference/schedules" element={<SchedulesPage />} />
              <Route path="/schedules/feedback/:sessionId" element={<SessionFeedbackPage />} />
              <Route path="/conference/schedules/feedback/:sessionId" element={<SessionFeedbackPage />} />

              <Route path="/evidence-matrix" element={<EvidenceMatrixPage />} />
              <Route path="/conference/evidence-matrix" element={<EvidenceMatrixPage />} />

              <Route path="/sessions" element={<SessionsPage />} />
              <Route path="/conference/sessions" element={<SessionsPage />} />

              <Route path="/topics" element={<TopicsPage />} />
              <Route path="/conference/topics" element={<TopicsPage />} />

              <Route path="/exhibitors" element={<ExhibitorsPage />} />
              <Route path="/conference/exhibitors" element={<ExhibitorsPage />} />

              <Route path="/delegates" element={<DelegatesPage />} />
              <Route path="/conference/delegates" element={<DelegatesPage />} />
              <Route path="/top-delegates" element={<TopDelegatesPage />} />
              <Route path="/conference/top-delegates" element={<TopDelegatesPage />} />
              <Route path="/delegate-sync-differences" element={<DelegateSyncDifferencesPage />} />
              <Route path="/conference/delegate-sync-differences" element={<DelegateSyncDifferencesPage />} />
              <Route path="/delegate-bans" element={<DelegateBansPage />} />
              <Route path="/conference/delegate-bans" element={<DelegateBansPage />} />

              {/* Agent Settings */}
              <Route path="/send-to-email" element={<SendToEmailPage />} />
              <Route path="/conference/send-to-email" element={<SendToEmailPage />} />
              <Route path="/agent-settings/send-to-email" element={<SendToEmailPage />} />

              <Route path="/campaigns" element={<CampaignsPage />} />
              <Route path="/campaigns/create" element={<CreateCampaignPage />} />
              <Route path="/campaigns/:id/logs" element={<CampaignLogsPage />} />
              <Route path="/campaigns/logs/:id" element={<CampaignLogsPage />} />
              <Route path="/conference/campaigns" element={<CampaignsPage />} />
              <Route path="/conference/campaigns/create" element={<CreateCampaignPage />} />
              <Route path="/conference/campaigns/:id/logs" element={<CampaignLogsPage />} />
              <Route path="/agent-settings/campaigns" element={<CampaignsPage />} />
              <Route path="/agent-settings/campaigns/create" element={<CreateCampaignPage />} />
              <Route path="/agent-settings/campaigns/:id/logs" element={<CampaignLogsPage />} />

              <Route path="/templates" element={<TemplatesPage />} />
              <Route path="/conference/templates" element={<TemplatesPage />} />
              <Route path="/agent-settings/templates" element={<TemplatesPage />} />

              {/* Conference Features */}
              <Route path="/polls" element={<PollsPage />} />
              <Route path="/conference/polls" element={<PollsPage />} />
              <Route path="/agent-settings/polls" element={<PollsPage />} />

              <Route path="/qa" element={<QAPage />} />
              <Route path="/conference/qa" element={<QAPage />} />
              <Route path="/conference/qna" element={<QAPage />} />

              {/* KAi Knowledge AI Management */}
              <Route path="/kai" element={<KaiPage />} />
              <Route path="/conference/kai" element={<KaiPage />} />
              <Route path="/knowledge" element={<KaiPage />} />
              <Route path="/kai-sync" element={<KaiPage />} />
              <Route path="/kai/questions" element={<KaiQuestionsPage />} />
              <Route path="/conference/kai-questions" element={<KaiQuestionsPage />} />

              {/* System */}
              <Route path="/users" element={<UsersPage />} />
              <Route path="/system/users" element={<UsersPage />} />

              <Route path="/groups" element={<GroupsPage />} />
              <Route path="/system/groups" element={<GroupsPage />} />
              <Route path="/admin/auth/group" element={<GroupsPage />} />

              {/* Profile */}
              <Route path="/profile" element={<UserProfiles />} />

              {/* Brochure Settings */}
              <Route path="/brochure-settings" element={<WebsiteSettingsPage />} />
              <Route path="/settings/brochure" element={<WebsiteSettingsPage />} />
              <Route path="/brochure" element={<WebsiteSettingsPage />} />

              {/* Push Notifications */}
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/push-notifications" element={<NotificationsPage />} />

              {/* Moderation */}
              <Route path="/moderation" element={<Navigate to="/moderation/reports" replace />} />
              <Route path="/moderation/reports" element={<ModerationPage />} />
              <Route path="/moderation/blocked-content" element={<ModerationPage />} />

              {/* Legal & Compliance */}
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/system/privacy-policy" element={<PrivacyPolicyPage />} />
            </Route>

            {/* Standalone Protected Full-Width Views (Without Sidebar) */}
            <Route path="/kai/live-transcript" element={<LiveTranscriptPage />} />
            <Route path="/live-transcript" element={<LiveTranscriptPage />} />
            <Route path="/conference/live-transcript" element={<LiveTranscriptPage />} />
          </Route>

          {/* Public Standalone Legal Routes */}
          <Route path="/privacy" element={<StandalonePrivacyPolicy />} />
          <Route path="/public/privacy-policy" element={<StandalonePrivacyPolicy />} />

          {/* Public Auth Routes */}
          <Route element={<PublicRoute />}>
            <Route path="/signin" element={<SignIn />} />
            <Route path="/login" element={<Navigate to="/signin" replace />} />
            <Route path="/signup" element={<Navigate to="/signin" replace />} />
          </Route>

          {/* Fallback 404 Route */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Router>
    </InstantTooltipProvider>
  </ToastProvider>
);
}
