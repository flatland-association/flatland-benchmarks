import { Injectable, inject } from '@angular/core'
import { ActivatedRouteSnapshot, CanActivate, GuardResult, RouterStateSnapshot } from '@angular/router'
import { AuthService } from '../features/auth/auth.service'

@Injectable({
  providedIn: 'root',
})
/**
 * Class providing guard functions to be used in routes.
 */
export class AuthGuard implements CanActivate {
  private authService = inject(AuthService)

  /**
   * The default `CanActivateFn`, checks if current user is logged in, once the
   * login is restored after a page load (`AuthService.ready`). If the user is
   * not logged in, a login flow is started: a popup after a click, else a
   * redirect of the whole page to the login form (see `AuthService.logIn`).
   */
  async canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): Promise<GuardResult> {
    await this.authService.ready
    if (this.authService.isLoggedIn()) return true
    // the popup navigates to `state.url` on success
    this.authService.logIn(state.url).catch((error) => console.warn('Login did not complete', error))
    return false
  }
}
