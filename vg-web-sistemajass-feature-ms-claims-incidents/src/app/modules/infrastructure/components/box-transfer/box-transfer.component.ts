import { CommonModule } from '@angular/common';
import Swal from 'sweetalert2';
import { Component, OnInit } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { BoxService } from '../../../../core/services/box.service';
import { UploadService } from '../../../../core/services/upload.service';
import { WaterBoxTransfer, Status, WaterBox } from 'app/core/models/box.model';
import { forkJoin, Observable } from 'rxjs';

enum DocumentType {
  PDF = 'pdf',
  JPG = 'jpg',
  PNG = 'png',
  DOCX = 'docx',
  XLSX = 'xlsx',
  OTHER = 'other'
}

@Component({
  selector: 'app-box-transfer',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './box-transfer.component.html',

})
export class BoxTransferComponent implements OnInit {
  transfers: WaterBoxTransfer[] = [];
  loading = false;
  showModal = false;
  isEdit = false;
  currentId: number | null = null;
  form: FormGroup;

  constructor(
    private boxService: BoxService,
    private fb: FormBuilder,
    private uploadService: UploadService
  ) {
    this.form = this.fb.group({
      oldAssignmentId: ['', Validators.required],
      newAssignmentId: ['', Validators.required],
      transferReason: ['', Validators.required],
      documents: this.fb.array([]),
      createdAt: ['']
    });
     this.addDocument(); // Add one document field by default
   }

   addDocument(): void {
     this.documents.push(this.newDocument());
   }

   get documents(): FormArray {
     return this.form.get('documents') as FormArray;
   }

   newDocument(name: string = '', type: DocumentType = DocumentType.OTHER, file: File | null = null): FormGroup {
     return this.fb.group({
       name: [name, Validators.required],
       type: [type, Validators.required],
       file: [file]
     });
   }

   removeDocument(i: number): void {
     this.documents.removeAt(i);
   }

   setDocuments(documents: { url: string, type: DocumentType }[] | string[]): void {
    this.documents.clear();
    documents.forEach(doc => {
      const url = typeof doc === 'string' ? doc : doc.url;
      const fileName = url.split('/').pop() || '';
      const documentType = typeof doc === 'string' 
        ? this.detectDocumentType(fileName) 
        : doc.type;
      this.documents.push(this.newDocument(fileName, documentType));
    });
  }

   detectDocumentType(fileName: string): DocumentType {
     const extension = fileName.split('.').pop()?.toLowerCase();
     switch (extension) {
       case 'pdf': return DocumentType.PDF;
       case 'jpg':
       case 'jpeg': return DocumentType.JPG;
       case 'png': return DocumentType.PNG;
       case 'docx': return DocumentType.DOCX;
       case 'xlsx': return DocumentType.XLSX;
       default: return DocumentType.OTHER;
     }
   }

  onFileSelected(event: any, index: number): void {
    const file: File = event.target.files[0];
    if (file) {
      const documentType = this.detectDocumentType(file.name);
      this.documents.at(index).patchValue({
        name: file.name,
        type: documentType,
        file: file
      });
    }
  }


  deleteTransfer(id: number) {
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
        this.boxService.deleteWaterBoxTransfer(id).subscribe(() => {
          this.fetchTransfers();
          Swal.fire('¡Eliminado!', 'La transferencia ha sido eliminada.', 'success');
        });
      }
    });
  }

  restoreTransfer(id: number) {
    Swal.fire({
      title: '¿Estás seguro de restaurar?',
      text: 'Esta acción restaurará la transferencia.',
      icon: 'info',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Sí, restaurar',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        this.boxService.restoreWaterBoxTransfer(id).subscribe(() => {
          this.fetchTransfers();
          Swal.fire('¡Restaurado!', 'La transferencia ha sido restaurada.', 'success');
        });
      }
    });
  }

  ngOnInit() {
    this.fetchTransfers();
  }

  fetchTransfers() {
    this.loading = true;
    this.boxService.getAllWaterBoxTransfers().subscribe({
      next: (data) => { this.transfers = data.sort((a, b) => a.id - b.id); this.loading = false; },
      error: () => { this.loading = false; }
    });
  }

  openModal(edit: boolean = false, transfer?: WaterBoxTransfer) {
    this.showModal = true;
    this.isEdit = edit;
    if (this.isEdit && transfer) {
      this.currentId = transfer.id;
      this.form.patchValue({ ...transfer, documents: null }); // Patch other values first
      this.setDocuments(transfer.documents || []);
    } else {
      this.currentId = null;
      this.form.reset();
      this.documents.clear(); // Clear existing documents
      this.addDocument(); // Add one document field by default
    }
  }

  closeModal() {
    this.showModal = false;
    this.form.reset();
    this.currentId = null;
  }

  submit() {
    if (this.form.invalid) return;

    const documentsToUpload = this.documents.controls.map(control => control.value);
    const uploadObservables = documentsToUpload.map(doc => {
      if (doc.file) {
        return this.uploadService.uploadFile(doc.file);
      } else {
        return new Observable(observer => {
          observer.next({ url: doc.name }); // If no new file, use existing URL (name field)
          observer.complete();
        });
      }
    });

    forkJoin(uploadObservables).subscribe({
      next: (uploadedDocs: any[]) => {
        const documentUrls = uploadedDocs.map(doc => doc.url);
        const value = { ...this.form.value, documents: documentUrls };

        if (this.isEdit && this.currentId !== null) {
          this.boxService.updateWaterBoxTransfer(this.currentId, value).subscribe({
            next: () => {
              this.fetchTransfers();
              this.closeModal();
            },
            error: (err: any) => {
              console.error('Error updating transfer:', err);
              Swal.fire('Error', 'Hubo un problema al actualizar la transferencia.', 'error');
            }
          });
        } else {
          this.boxService.createWaterBoxTransfer(value).subscribe({
            next: () => {
              this.fetchTransfers();
              this.closeModal();
            },
            error: (err: any) => {
              console.error('Error creating transfer:', err);
              Swal.fire('Error', 'Hubo un problema al crear la transferencia.', 'error');
            }
          });
        }
      },
      error: (err: any) => {
        console.error('Error uploading documents:', err);
        Swal.fire('Error', 'Hubo un problema al subir los documentos.', 'error');
      }
    });
    }
  }
