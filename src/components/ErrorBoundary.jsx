import { Component, useState } from 'react';
import ErrorScreen from './ErrorScreen.jsx';

export class ErrorBoundary extends Component {
  state = { hasError: false, error: null, errorInfo: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
  }

  handleRestart = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return <ErrorScreen error={this.state.error} onRestart={this.handleRestart} />;
    }
    return this.props.children;
  }
}

export default function withErrorBoundary({ children }) {
  const [hasError, setHasError] = useState(false);
  const [error, setError] = useState(null);

  if (hasError) {
    return <ErrorScreen error={error} onRestart={() => window.location.reload()} />;
  }

  return children;
}
