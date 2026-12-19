import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Feedback.jsx';

export default function NotFound() {
  return (
    <EmptyState icon="🧭" title="Page not found">
      This trail doesn&apos;t lead anywhere. <Link to="/">Go back home</Link>.
    </EmptyState>
  );
}
