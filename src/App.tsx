import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import FormsList from './pages/FormsList';
import FormBuilder from './pages/FormBuilder';
import Responses from './pages/Responses';
import PublicForm from './pages/PublicForm';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <Routes>
      <Route path="/f/:slug" element={<PublicForm />} />
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/forms" element={<FormsList />} />
          <Route path="/forms/:id" element={<FormBuilder />} />
          <Route path="/forms/:id/responses" element={<Responses />} />
        </Route>
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
