import { Navigate, type RouteObject } from 'react-router';
import App from './App';
import { NotFoundPage } from './components/app/NotFoundPage';
import { NOT_FOUND_ROUTE_ID } from './notFoundRoute';
import {
  PlanEditorRoute,
  PlanListRoute,
  PlanRoute,
  ProfileFormRoute,
} from './components/app/routePages';

// the app's pages by path, all shown inside App
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/plans" replace /> },
      { path: 'plans', element: <PlanListRoute /> },
      { path: 'plans/:planId', element: <PlanRoute /> },
      { path: 'plans/:planId/edit', element: <PlanEditorRoute /> },
      { path: 'profiles/new', element: <ProfileFormRoute /> },
      { path: 'profiles/:profileId/edit', element: <ProfileFormRoute /> },
      { id: NOT_FOUND_ROUTE_ID, path: '*', element: <NotFoundPage /> },
    ],
  },
];
