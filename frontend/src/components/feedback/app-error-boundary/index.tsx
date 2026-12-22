import { Component, type ReactNode } from 'react';
import { ErrorPage } from '../error-page';

export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Lỗi không xác định') };
  }

  render() {
    return this.state.error ? <ErrorPage error={this.state.error} fullScreen /> : this.props.children;
  }
}
