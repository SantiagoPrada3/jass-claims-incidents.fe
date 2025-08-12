import { Component, OnInit, OnDestroy } from '@angular/core'; // <-- MODIFICADO
import { forkJoin, Subject } from 'rxjs'; // <-- MODIFICADO
import { debounceTime, distinctUntilChanged, takeUntil } from 'rxjs/operators'; // <-- AÑADIDO
import Swal from 'sweetalert2';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators, FormControl } from '@angular/forms'; // <-- MODIFICADO
import { BoxService, UserClient } from '../../../../core/services/box.service';
import { WaterBox, BoxType, Status, WaterBoxAssignment } from 'app/core/models/box.model';
import { AuthService } from 'app/core/services/auth.service';
import { OrganizationService } from '../../../../core/services/organization.service';
import { organization } from '../../../../core/models/organization.model';

@Component({
  selector: 'app-water-box',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './water-box.component.html',
})
export class WaterBoxComponent implements OnInit, OnDestroy { // <-- MODIFICADO
  boxes: WaterBox[] = [];
  allBoxes: WaterBox[] = [];

  loading = false;
  showModal = false;
  isEdit = false;
  form: FormGroup;
  currentId: number | null = null;

  statusOptions = [Status.ACTIVE, Status.INACTIVE];
  boxTypes = Object.values(BoxType);
  showDetailsModal = false;
  selectedBox: WaterBox | null = null;

  // --- INICIO: CÓDIGO AÑADIDO PARA EL BUSCADOR ---
  searchControl = new FormControl('');
  private selectedTypeFilter: string = '';
  private unsubscribe$ = new Subject<void>();
  // --- FIN: CÓDIGO AÑADIDO PARA EL BUSCADOR ---

  // Datos adicionales para mostrar nombres en lugar de IDs
  organizations: organization[] = [];
  assignments: WaterBoxAssignment[] = [];
  clientUsers: UserClient[] = [];

  constructor(
    private boxService: BoxService,
    private fb: FormBuilder,
    private authService: AuthService,
    private organizationService: OrganizationService
  ) {
      this.form = this.fb.group({
        organizationId: ['', [Validators.required]],
        boxCode: ['', [Validators.pattern('^[a-zA-Z0-9]*$')]],
        boxType: ['', Validators.required],
        installationDate: ['', Validators.required],
        status: [Status.ACTIVE, Validators.required]
      });
  }

  ngOnInit() {
    this.fetchBoxes();
    this.setupSearchListener(); // <-- AÑADIDO
    this.loadOrganizations();
    this.loadAssignments();
    this.loadUsers();
  }

  // --- INICIO: CÓDIGO AÑADIDO PARA EL BUSCADOR ---
  ngOnDestroy(): void {
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  private setupSearchListener(): void {
    this.searchControl.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      takeUntil(this.unsubscribe$)
    ).subscribe(() => {
      this.applyFilters();
    });
  }

  private applyFilters(): void {
    const searchTerm = this.searchControl.value?.toLowerCase() || '';
    let filteredData = [...this.allBoxes];

    if (this.selectedTypeFilter) {
      filteredData = filteredData.filter(box => box.boxType === this.selectedTypeFilter);
    }

    if (searchTerm) {
      filteredData = filteredData.filter(box => 
        box.boxCode.toLowerCase().includes(searchTerm)
      );
    }
    
    this.boxes = filteredData;
  }
  // --- FIN: CÓDIGO AÑADIDO PARA EL BUSCADOR ---

  fetchBoxes(activeOnly: boolean = true) {
    this.loading = true;
    const fetchObservable = activeOnly ? this.boxService.getAllActiveWaterBoxes() : this.boxService.getAllInactiveWaterBoxes();

    fetchObservable.subscribe({
      next: (boxes) => {
        this.allBoxes = boxes.sort((a, b) => a.id - b.id);
        // this.boxes = [...this.allBoxes]; // <-- LÍNEA ORIGINAL REEMPLAZADA
        this.applyFilters(); // <-- LÍNEA NUEVA
        this.loading = false;
      },
      error: () => { this.loading = false; }
    });
  }

  fetchInactiveBoxes() {
    this.fetchBoxes(false);
  }

  filterBoxesByType(event: Event) {
    this.selectedTypeFilter = (event.target as HTMLSelectElement).value; // <-- MODIFICADO
    this.applyFilters(); // <-- MODIFICADO
  }

  openModal(edit: boolean = false, box?: WaterBox) {
    this.showModal = true;
    this.isEdit = edit;
    if (edit && box) {
      this.currentId = box.id;
      this.form.patchValue({ ...box, boxCode: box.boxCode.replace('WB-', '') });
      this.form.get('organizationId')?.disable({ emitEvent: false });
    } else {
      this.currentId = null;
      this.form.reset({ status: Status.ACTIVE });
      const orgId = this.authService.getCurrentOrganizationId();
      if (!orgId) {
        this.showModal = false;
        Swal.fire('Error', 'Tu usuario no tiene una organización asignada. No es posible crear una caja de agua.', 'error');
        return;
      }
      this.form.get('organizationId')?.setValue(orgId, { emitEvent: false });
      this.form.get('organizationId')?.disable({ emitEvent: false });
    }
  }

  closeModal() {
    this.showModal = false;
    this.form.reset({ status: Status.ACTIVE });
    this.currentId = null;
  }

  viewDetails(box: WaterBox) {
    this.selectedBox = box;
    this.showDetailsModal = true;
  }

  closeDetailsModal() {
    this.showDetailsModal = false;
    this.selectedBox = null;
  }

  submit() {
    if (this.form.invalid) {
      Swal.fire('Error', 'Por favor, complete todos los campos requeridos y válidos.', 'error');
      return;
    }
    const raw = this.form.getRawValue();
    const value = { ...raw, boxCode: `WB-${raw.boxCode}` };
    if (this.isEdit && this.currentId) {
      this.boxService.updateWaterBox(this.currentId, value).subscribe(() => {
        this.fetchBoxes();
        this.closeModal();
        Swal.fire('¡Actualizado!', 'La caja de agua ha sido actualizada.', 'success');
      });
    } else {
      this.boxService.createWaterBox(value).subscribe(() => {
        this.fetchBoxes();
        this.closeModal();
        Swal.fire('¡Creado!', 'La caja de agua ha sido creada.', 'success');
      });
    }
  }

  deleteBox(id: number) {
    Swal.fire({
      title: '¿Estás seguro?',
      text: 'No podrás revertir esto.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        this.boxService.deleteWaterBox(id).subscribe({
          next: () => {
            this.fetchBoxes();
            Swal.fire('¡Eliminado!', 'La caja de agua ha sido eliminada.', 'success');
          },
          error: (err) => {
            let errorMessage = 'No se pudo eliminar la caja de agua.';
            if (err.error && err.error.message && err.error.message.includes('asignación')) {
              errorMessage = 'No se puede eliminar la caja de agua porque tiene asignaciones activas.';
            } else if (err.error && err.error.message) {
              errorMessage = err.error.message;
            }
            Swal.fire('Error', errorMessage, 'error');
          }
        });
      }
    });
  }

  restoreBox(id: number) {
    Swal.fire({
      title: '¿Estás seguro de restaurar?',
      text: 'Esta acción restaurará la caja de agua.',
      icon: 'info',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Sí, restaurar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        this.boxService.restoreWaterBox(id).subscribe(() => {
          this.fetchBoxes();
          Swal.fire('¡Restaurado!', 'La caja de agua ha sido restaurada.', 'success');
        });
      }
    });
  }

  loadOrganizations(): void {
    this.organizationService.getAllOrganization().subscribe({
      next: (organizations) => {
        this.organizations = organizations;
      },
      error: (err) => {
        console.error('Error fetching organizations', err);
      }
    });
  }

  loadAssignments(): void {
    this.boxService.getAllActiveWaterBoxAssignments().subscribe({
      next: (assignments) => {
        this.assignments = assignments;
      },
      error: (err) => {
        console.error('Error fetching assignments', err);
      }
    });
  }

  loadUsers(): void {
    this.boxService.getClients().subscribe({
      next: (users) => {
        this.clientUsers = users;
      },
      error: (err) => {
        console.error('Error fetching client users', err);
      }
    });
  }

  getOrganizationName(organizationId: string): string {
    const organization = this.organizations.find(org => org.organizationId === organizationId);
    return organization ? organization.organizationName : organizationId;
  }

  getAssignmentInfo(assignmentId: number): string {
    const assignment = this.assignments.find(a => a.id === assignmentId);
    if (!assignment) return 'No Asignado';
    
    const user = this.clientUsers.find(u => u.id === assignment.userId);
    const userName = user ? user.fullName : assignment.userId;
    return `Asignado a: ${userName}`;
  }
}