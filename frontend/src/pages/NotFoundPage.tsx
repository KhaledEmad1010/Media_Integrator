import { Link } from 'react-router';
import { EmptyState } from '../components/States';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="page page-center">
      <EmptyState title="Page not found" action={<Link to="/feed" className="button button-primary">Go to your feed</Link>}>
        This page does not exist. It may have moved, or the link is incomplete.
      </EmptyState>
    </div>
  );
}
