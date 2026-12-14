import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StoreProvider } from './state/store';
import { Layout } from './components/Layout';
import { TodayPage } from './pages/Today';
import { PracticePage } from './pages/Practice';
import { LearnPage, SkillPage } from './pages/Learn';
import { LabPage } from './pages/Lab';
import { PlacementPage } from './pages/Placement';
import { AnalyticsPage, CalendarPage, ProgressPage } from './pages/Progress';
import { AssessmentPage, AssessmentsPage, NewAssessmentPage } from './pages/Assessments';
import { FeedbackPage, JournalEditPage, JournalPage, SummariesPage } from './pages/Journal';
import { ContentCalendarPage, ContentPage, ContentPromptsPage, SharePage } from './pages/Content';
import { SettingsPage } from './pages/Settings';

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<TodayPage />} />
            <Route path="practice/:date/:mode/:aid" element={<PracticePage />} />
            <Route path="placement" element={<PlacementPage />} />
            <Route path="learn" element={<LearnPage />} />
            <Route path="learn/lab" element={<LabPage />} />
            <Route path="learn/skill/:id" element={<SkillPage />} />
            <Route path="progress" element={<ProgressPage />} />
            <Route path="progress/calendar" element={<CalendarPage />} />
            <Route path="progress/analytics" element={<AnalyticsPage />} />
            <Route path="progress/assessments" element={<AssessmentsPage />} />
            <Route path="assessments/new/:kind" element={<NewAssessmentPage />} />
            <Route path="assessments/:id" element={<AssessmentPage />} />
            <Route path="journal" element={<JournalPage />} />
            <Route path="journal/new" element={<JournalEditPage />} />
            <Route path="journal/summaries" element={<SummariesPage />} />
            <Route path="journal/feedback" element={<FeedbackPage />} />
            <Route path="journal/:id" element={<JournalEditPage />} />
            <Route path="content" element={<ContentPage />} />
            <Route path="content/calendar" element={<ContentCalendarPage />} />
            <Route path="content/prompts" element={<ContentPromptsPage />} />
            <Route path="content/share" element={<SharePage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </StoreProvider>
  );
}
